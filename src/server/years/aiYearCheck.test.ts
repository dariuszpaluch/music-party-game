import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import fsPromises from 'fs/promises';
import { tmpdir } from 'os';
import path from 'path';

import type { SongRow, SongsPage } from '../../shared/songs';
import type { AiAnswer, YearCheckStatus, YearsStatus } from '../../shared/years';
import { KvStore } from '../core';
import { captureError } from '../core/errorTracking';
import { createFakeAiYears } from '../testing/fakeAiYears';
import { createFakeMusicBrainz } from '../testing/fakeMusicBrainz';
import { startTestParty, type TestParty } from '../testing/testParty';

jest.mock('../core/errorTracking', () => ({
  ...jest.requireActual<object>('../core/errorTracking'),
  captureError: jest.fn(),
}));

const HEAD = 'artist,title,year,spotify,status,proposed_musicbrainz,proposed_ai\n';
const LIMIT = 100;
const link = (id: string): string => `https://open.spotify.com/track/${id}`;
const song = (id: string, year: number, cells = ',,'): string => `Band,${id},${year},${link(id)},${cells}\n`;
const IDLE_PROVIDERS: YearCheckStatus['providers'] = {
  musicBrainz: { state: 'idle', current: null },
  ai: { state: 'idle', current: null },
};
/** AI gets this song first, so a held answer about it keeps the AI worker busy. */
const WAITS_FOR_AI = song('X', 1990, 'to-confirm,1980,');
const keyOf = (id: string): string => `${id}|Band`;
const ids = (count: number): string[] => Array.from({ length: count }, (_, index) => `S${index}`);

describe('the AI second opinion of the Year check', () => {
  let dir: string;
  let party: TestParty;
  let musicBrainz: ReturnType<typeof createFakeMusicBrainz>;
  let ai: ReturnType<typeof createFakeAiYears>;

  type Found = { musicBrainzYears?: Record<string, number>; aiYears?: Record<string, AiAnswer> };

  const start = async (
    { musicBrainzYears = {}, aiYears = {} }: Found,
    options: { hasKey?: boolean; limit?: number; hostKey?: string; store?: KvStore } = {},
  ): Promise<void> => {
    const { hasKey = true, limit = LIMIT, hostKey, store } = options;
    musicBrainz = createFakeMusicBrainz(
      Object.fromEntries(
        Object.entries(musicBrainzYears).map(([id, year]) => [
          keyOf(id),
          [{ title: id, artist: 'Band', score: 100, year }],
        ]),
      ),
    );
    ai = createFakeAiYears(Object.fromEntries(Object.entries(aiYears).map(([id, year]) => [keyOf(id), year])));
    party = await startTestParty({
      collectionsDir: dir,
      hostKey,
      ...(store && { store }),
      musicBrainz,
      yearAi: hasKey ? { client: ai, limit } : undefined,
    });
  };

  const hostUrl = (route: string): string => `${party.url}/api/host/${route}`;
  const post = (route: string, body?: object): Promise<Response> => party.send(`/api/host/years/${route}`, body);
  const setYear = (year: number): Promise<Response> => party.put('/api/host/songs/A/year', { year });

  const job = async (): Promise<YearCheckStatus> => ((await (await fetch(hostUrl('years'))).json()) as YearsStatus).job;

  const untilIdle = async (): Promise<YearCheckStatus> => {
    for (let i = 0; i < 200; i += 1) {
      const status = await job();

      if (!status.running) {
        return status;
      }

      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    throw new Error('check did not end');
  };

  const runCheck = async (spotifyIds?: string[]): Promise<YearCheckStatus> => {
    await post('check', { spotifyIds });

    return untilIdle();
  };

  type Held = { asked: Promise<void>; release: () => void };

  const createGate = (): { open: () => void; opened: Promise<void> } => {
    let open = (): void => undefined;
    const opened = new Promise<void>((resolve) => {
      open = resolve;
    });

    return { open, opened };
  };

  /** Holds each answer about the song until `release`. */
  const holdAi = (id: string): Held => {
    const [asked, held] = [createGate(), createGate()];
    const { findYear } = ai;

    ai.findYear = async (askedSong) => {
      const answer = await findYear(askedSong);

      if (askedSong.title === id) {
        asked.open();
        await held.opened;
      }

      return answer;
    };

    return { asked: asked.opened, release: held.open };
  };

  const holdMusicBrainz = (id: string): Held => {
    const [asked, held] = [createGate(), createGate()];
    const { searchRecordings } = musicBrainz;

    musicBrainz.searchRecordings = async (title, artist) => {
      const recordings = await searchRecordings(title, artist);

      if (title === id) {
        asked.open();
        await held.opened;
      }

      return recordings;
    };

    return { asked: asked.opened, release: held.open };
  };

  const until = async (isTrue: () => boolean | Promise<boolean>): Promise<void> => {
    for (let i = 0; i < 200; i += 1) {
      if (await isTrue()) {
        return;
      }

      await new Promise((resolve) => setTimeout(resolve, 5));
    }

    throw new Error('it did not happen');
  };

  const untilRows = (rows: string): Promise<void> => until(() => read() === rows);

  const save = (rows: string, name = 'a.csv'): void => writeFileSync(path.join(dir, name), HEAD + rows);
  const read = (name = 'a.csv'): string => readFileSync(path.join(dir, name), 'utf8').replace(HEAD, '');

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'ai-years-'));
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.mocked(captureError).mockClear();
  });
  afterEach(async () => {
    await party.stop();
    jest.restoreAllMocks();
    rmSync(dir, { recursive: true });
  });

  describe.each(['MusicBrainz', 'AI'])('when %s answers first', (first) => {
    it.each<[string, Found, string]>([
      [
        'both give another year, the same one',
        { musicBrainzYears: { A: 1973 }, aiYears: { A: 1973 } },
        song('A', 1973, 'auto-confirmed,,1973'),
      ],
      [
        'both give a later year, the same one',
        { musicBrainzYears: { A: 2010 }, aiYears: { A: 2010 } },
        song('A', 2010, 'auto-confirmed,,2010'),
      ],
      [
        'AI gives a third year',
        { musicBrainzYears: { A: 1973 }, aiYears: { A: 1980 } },
        song('A', 2004, 'to-confirm,1973,1980'),
      ],
      [
        'AI gives the year of the song, but MusicBrainz another one',
        { musicBrainzYears: { A: 1973 }, aiYears: { A: 2004 } },
        song('A', 2004, 'auto-confirmed,,2004'),
      ],
      ['AI gives no year', { musicBrainzYears: { A: 1973 } }, song('A', 2004, 'to-confirm,1973,unknown')],
      ['AI gives a year, but MusicBrainz has no match', { aiYears: { A: 1973 } }, song('A', 2004, 'to-confirm,,1973')],
      [
        'AI gives the year of the song, but MusicBrainz has no match',
        { aiYears: { A: 2004 } },
        song('A', 2004, 'auto-confirmed,,2004'),
      ],
      ['AI gives no year, and MusicBrainz has no match', {}, song('A', 2004, 'to-confirm,,unknown')],
    ])('%s', async (_, found, expected) => {
      save(song('A', 2004));
      await start(found);
      const [heldMusicBrainz, heldAi] = [holdMusicBrainz('A'), holdAi('A')];
      const [firstHeld, secondHeld] = first === 'AI' ? [heldAi, heldMusicBrainz] : [heldMusicBrainz, heldAi];
      await post('check');
      await Promise.all([firstHeld.asked, secondHeld.asked]);
      firstHeld.release();
      await new Promise((resolve) => setTimeout(resolve, 20));
      secondHeld.release();
      expect(await untilIdle()).toMatchObject({ stopped: null, left: 0, run: { done: 1, left: 0 } });
      expect(ai.asked).toEqual([keyOf('A')]);
      expect(read()).toBe(expected);
    });
  });

  describe('an AI answer that does not confirm the year, before MusicBrainz answers', () => {
    const aiOnly = (id: string, answer: AiAnswer): string => song(id, 2004, `to-confirm,pending,${answer}`);

    /** Ends with AI idle and the request to MusicBrainz about the song still open. */
    const answerOnlyAi = async (rows: string, id = 'A', body?: object): Promise<Held> => {
      const held = holdMusicBrainz(id);
      await post('check', body);
      await held.asked;
      await untilRows(rows);
      await until(async () => (await job()).providers.ai.state === 'idle');

      return held;
    };

    const songOf = async (tab: string): Promise<SongRow[]> =>
      ((await (await fetch(hostUrl(`songs?collection=all&tab=${tab}`))).json()) as SongsPage).items;

    it.each<[string, AiAnswer, number]>([
      ['another year', 1980, 1980],
      ['`unknown`', 'unknown', 2004],
    ])('is in the file and in the Song list at once, and does not count as done: %s', async (_, answer, gameYear) => {
      save(song('A', 2004));
      save(song('A', 2004), 'b.csv');
      await start({ aiYears: { A: answer } });
      const held = await answerOnlyAi(aiOnly('A', answer));
      expect(read('b.csv')).toBe(aiOnly('A', answer));
      expect(await songOf('unchecked')).toEqual([]);
      expect(await songOf('unsure')).toMatchObject([
        { spotifyId: 'A', year: gameYear, unsure: true, proposedMusicBrainz: 'pending', proposedAi: answer },
      ]);
      expect(await job()).toMatchObject({
        running: true,
        done: 0,
        left: 1,
        unsure: 1,
        providers: { musicBrainz: { state: 'asking', current: { spotifyId: 'A' } } },
        run: { done: 0, left: 1 },
      });
      held.release();
      expect(await untilIdle()).toMatchObject({ done: 1, left: 0, unsure: 1, run: { done: 1, left: 0 } });
      expect(read()).toBe(song('A', 2004, `to-confirm,,${answer}`));
      expect(read('b.csv')).toBe(read());
    });

    it.each<[string, Record<string, number>, string]>([
      ['the year of AI', { A: 1980 }, song('A', 1980, 'auto-confirmed,,1980')],
      ['the Collection year', { A: 2004 }, song('A', 2004, 'auto-confirmed,,1980')],
      ['a third year', { A: 1973 }, song('A', 2004, 'to-confirm,1973,1980')],
      ['no match', {}, song('A', 2004, 'to-confirm,,1980')],
    ])('then MusicBrainz gives %s', async (_, musicBrainzYears, expected) => {
      save(song('A', 2004));
      save(song('A', 2004), 'b.csv');
      await start({ musicBrainzYears, aiYears: { A: 1980 } });
      const held = await answerOnlyAi(aiOnly('A', 1980));
      held.release();
      expect(await untilIdle()).toMatchObject({ stopped: null, left: 0, run: { done: 1, left: 0 } });
      expect([read(), read('b.csv')]).toEqual([expected, expected]);
      expect(ai.asked).toEqual([keyOf('A')]);
    });

    it.each([
      ['with an API key', { hasKey: true }],
      ['without an API key', { hasKey: false }],
      ['with no AI questions left', { limit: 0 }],
    ])('waits only for MusicBrainz in the next check, %s', async (_, options) => {
      save(aiOnly('A', 1980) + aiOnly('B', 'unknown'));
      await start({ musicBrainzYears: { A: 1980, B: 1973 } }, options);
      expect(await job()).toMatchObject({ done: 0, left: 2, unsure: 2 });
      await post('check', { collection: 'a' });
      expect(await untilIdle()).toMatchObject({ stopped: null, reachedAiLimit: null, left: 0 });
      expect(ai.asked).toEqual([]);
      expect(musicBrainz.asked).toEqual(['A', 'B'].map(keyOf));
      expect(read()).toBe(song('A', 1980, 'auto-confirmed,,1980') + song('B', 2004, 'to-confirm,1973,unknown'));
    });

    it('is confirmed with no request when the Collection year in the file became the year of AI', async () => {
      save(song('A', 1980, 'to-confirm,pending,1980'));
      await start({});
      expect(await runCheck()).toMatchObject({ stopped: null, left: 0 });
      expect([musicBrainz.asked, ai.asked]).toEqual([[], []]);
      expect(read()).toBe(song('A', 1980, 'auto-confirmed,,1980'));
    });

    it('waits for both when the file has `pending` but no AI answer', async () => {
      save(song('A', 2004, 'to-confirm,pending,'));
      await start({ musicBrainzYears: { A: 1973 }, aiYears: { A: 1973 } });
      expect(await runCheck()).toMatchObject({ stopped: null, left: 0 });
      expect(read()).toBe(song('A', 1973, 'auto-confirmed,,1973'));
    });

    it.each([
      ['a check of all songs', undefined],
      ['a check of chosen songs', { spotifyIds: ['A'] }],
    ])('goes on after a server restart with no second question: %s', async (_, body) => {
      const store = new KvStore(':memory:');
      save(song('A', 2004));
      await start({ aiYears: { A: 1980 } }, { store });
      const held = await answerOnlyAi(aiOnly('A', 1980), 'A', body);
      await party.stop();
      await start({ musicBrainzYears: { A: 1980 }, aiYears: { A: 1980 } }, { store });
      await untilRows(song('A', 1980, 'auto-confirmed,,1980'));
      expect([musicBrainz.asked, ai.asked]).toEqual([[keyOf('A')], []]);
      await untilIdle();
      held.release();
      store.close();
    });

    it.each([
      ['the year of AI', 1980],
      ['the Collection year', 2004],
    ])('the host can choose %s during the request, and an answer after that changes nothing', async (_, year) => {
      save(song('A', 2004));
      await start({ musicBrainzYears: { A: 1973 }, aiYears: { A: 1980 } });
      const held = await answerOnlyAi(aiOnly('A', 1980));
      expect((await setYear(year)).status).toBe(204);
      expect(read()).toBe(song('A', year, 'confirmed,,1980'));
      expect(await job()).toMatchObject({ done: 1, left: 0, unsure: 0, run: { done: 0, left: 0 } });
      held.release();
      await untilIdle();
      expect(read()).toBe(song('A', year, 'confirmed,,1980'));
    });

    it('the year of the host wins when the first write or the last one is in progress', async () => {
      const { writeFile } = fsPromises;

      for (const cells of ['to-confirm,pending,1980', 'to-confirm,1973,1980']) {
        save(song('A', 2004));
        await start({ musicBrainzYears: { A: 1973 }, aiYears: { A: 1980 } });
        const held = holdMusicBrainz('A');
        const [writing, go] = [createGate(), createGate()];
        jest.spyOn(fsPromises, 'writeFile').mockImplementation(async (...args) => {
          if (String(args[1]).includes(cells)) {
            writing.open();
            await go.opened;
          }

          return writeFile(...args);
        });
        await post('check');
        await held.asked;

        if (cells.includes('1973')) {
          await untilRows(aiOnly('A', 1980));
          held.release();
        }

        await writing.opened;
        const chosen = setYear(1999);
        held.release();
        go.open();
        expect((await chosen).status).toBe(204);
        await untilIdle();
        expect(read()).toMatch(/,1999,.*,confirmed,(1973)?,1980\n$/);
        await party.stop();
      }

      await start({});
    });

    it.each(['a stop', 'an error of MusicBrainz'])('stays in the file after %s', async (end) => {
      save(song('A', 2004));
      await start({ aiYears: { A: 1980 } });
      const { searchRecordings } = musicBrainz;
      const [asked, failed] = [createGate(), createGate()];

      musicBrainz.searchRecordings = async (_title, _artist, options) => {
        options?.signal?.addEventListener('abort', failed.open);
        asked.open();
        await failed.opened;

        throw new Error('bad answer');
      };

      await post('check');
      await asked.opened;
      await untilRows(aiOnly('A', 1980));

      if (end === 'a stop') {
        await post('stop');
      } else {
        failed.open();
      }

      expect(await untilIdle()).toMatchObject({ done: 0, left: 1, unsure: 1, queued: [] });
      expect(read()).toBe(aiOnly('A', 1980));
      musicBrainz.searchRecordings = searchRecordings;
      expect(await runCheck()).toMatchObject({ stopped: null, left: 0 });
      expect(ai.asked).toEqual([keyOf('A')]);
      expect(read()).toBe(song('A', 2004, 'to-confirm,,1980'));
    });

    it('comes after a stop: it is saved too', async () => {
      save(song('A', 2004));
      await start({ aiYears: { A: 1980 } });
      const [heldMusicBrainz, heldAi] = [holdMusicBrainz('A'), holdAi('A')];
      await post('check');
      await Promise.all([heldMusicBrainz.asked, heldAi.asked]);
      await post('stop');
      heldAi.release();
      await untilRows(aiOnly('A', 1980));
      heldMusicBrainz.release();
      await untilIdle();
      expect(read()).toBe(song('A', 2004, 'to-confirm,,1980'));
    });

    it('a failed question writes nothing', async () => {
      save(song('A', 2004) + song('B', 2004, 'to-confirm,pending,1980'));
      await start({});
      ai.findYear = () => Promise.reject(new Error('no credits'));
      const held = holdMusicBrainz('A');
      await post('check', { spotifyIds: ['A', 'B'] });
      await held.asked;
      await until(async () => (await job()).stopped === 'ai-failed');
      expect(read()).toBe(song('A', 2004) + song('B', 2004, 'to-confirm,pending,1980'));
      held.release();
      await untilIdle();
    });

    /** Checks the chosen song `A`, and ends with no new AI answer about it. */
    const checkWithoutAiAnswer = async (end: string, row: string, musicBrainzYear: number): Promise<void> => {
      save(row);
      save(WAITS_FOR_AI, 'b.csv');
      await start({ musicBrainzYears: { A: musicBrainzYear } }, { limit: end === 'the AI limit' ? 1 : LIMIT });
      const held = holdAi('X');

      if (end === 'an AI failure') {
        const { findYear } = ai;
        ai.findYear = (asked) => findYear(asked).then(() => Promise.reject(new Error('no credits')));
      }

      await post('check', { spotifyIds: ['X', 'A'] });
      await held.asked;
      await until(async () => (await job()).providers.musicBrainz.state === 'idle');
      expect(musicBrainz.asked).toEqual(['X', 'A'].map(keyOf));

      if (end === 'a stop') {
        await post('stop');
      }

      held.release();
      expect(await untilIdle()).toMatchObject({ queued: [], run: { left: 0 } });
      expect(ai.asked).toEqual([keyOf('X')]);
    };

    it.each(
      ['a stop', 'the AI limit', 'an AI failure'].flatMap((end) =>
        ['auto-confirmed,,', 'to-confirm,1970,1980'].map((cells) => [end, cells]),
      ),
    )(
      'a chosen song with a finished result keeps it when only MusicBrainz answered before %s: %s',
      async (end, cells) => {
        const kept = song('A', 2004, cells);
        await checkWithoutAiAnswer(end, kept, 1973);
        expect(read()).toBe(kept);
      },
    );

    const SAVED_AI_ANSWERS: [AiAnswer, string][] = [
      [1980, song('A', 1980, 'auto-confirmed,,1980')],
      ['unknown', song('A', 2004, 'to-confirm,1980,unknown')],
    ];

    it.each(
      ['a stop', 'the AI limit', 'an AI failure'].flatMap((end) =>
        SAVED_AI_ANSWERS.map(([answer, expected]) => [end, answer, expected] as const),
      ),
    )(
      'a chosen song with `pending` uses the AI answer of the file when %s ends the questions: %s',
      async (end, answer, expected) => {
        await checkWithoutAiAnswer(end, aiOnly('A', answer), 1980);
        expect(read()).toBe(expected);
      },
    );

    it.each(SAVED_AI_ANSWERS)(
      'a chosen song with `pending` uses the AI answer of the file without an API key: %s',
      async (answer, expected) => {
        save(aiOnly('A', answer));
        await start({ musicBrainzYears: { A: 1980 } }, { hasKey: false });
        await runCheck(['A']);
        expect(read()).toBe(expected);
      },
    );

    it.each(SAVED_AI_ANSWERS)(
      'a chosen song with `pending` uses the AI answer of the file when the new question about it fails: %s',
      async (answer, expected) => {
        save(aiOnly('A', answer));
        await start({ musicBrainzYears: { A: 1980 } });
        ai.findYear = () => Promise.reject(new Error('no credits'));
        expect(await runCheck(['A'])).toMatchObject({ stopped: 'ai-failed', left: 0 });
        expect(read()).toBe(expected);
      },
    );

    it.each(
      [
        ['without an API key', { hasKey: false }] as const,
        ['with a limit of 0 AI questions', { limit: 0 }] as const,
      ].flatMap(([setup, options]) =>
        ['auto-confirmed,,', 'to-confirm,1970,1980'].map((cells) => [setup, cells, options] as const),
      ),
    )('a chosen song with a finished result gets the result of MusicBrainz alone %s: %s', async (_, cells, options) => {
      save(song('A', 2004, cells));
      await start({ musicBrainzYears: { A: 1973 } }, options);
      await runCheck(['A']);
      expect(ai.asked).toEqual([]);
      expect(read()).toBe(song('A', 2004, 'to-confirm,1973,'));
    });

    it('a chosen `auto-confirmed` song that the AI limit left out is checked when the host allows more', async () => {
      save(song('X', 1990) + song('A', 2004, 'auto-confirmed,,'));
      await start({ musicBrainzYears: { A: 1973 } }, { limit: 1 });
      expect(await runCheck(['X', 'A'])).toMatchObject({ stopped: 'ai-limit-reached', reachedAiLimit: 1 });
      await post('more-ai');
      expect(await untilIdle()).toMatchObject({ stopped: null, reachedAiLimit: null });
      expect(ai.asked).toEqual(['X', 'A'].map(keyOf));
      expect(read()).toBe(song('X', 1990, 'to-confirm,,unknown') + song('A', 2004, 'to-confirm,1973,unknown'));
    });

    const FINISHED = ['auto-confirmed,,', 'to-confirm,1973,unknown', 'to-confirm,,unknown'];

    it.each(FINISHED)(
      'a chosen song with a finished result keeps it until both answers are there: %s',
      async (cells) => {
        const finished = song('A', 2004, cells);
        const unsure = cells.startsWith('to-confirm') ? 1 : 0;
        save(finished);
        await start({ musicBrainzYears: { A: 1975 }, aiYears: { A: 1980 } });
        const held = await answerOnlyAi(finished, 'A', { spotifyIds: ['A'] });
        expect(ai.asked).toEqual([keyOf('A')]);
        expect(await job()).toMatchObject({ done: 1, left: 0, unsure, run: { done: 0, left: 1 } });
        expect(read()).toBe(finished);
        held.release();
        expect(await untilIdle()).toMatchObject({ done: 1, left: 0, unsure: 1, run: { done: 1, left: 0 } });
        expect(read()).toBe(song('A', 2004, 'to-confirm,1975,1980'));
      },
    );

    it.each(['a stop', 'an error of MusicBrainz'].flatMap((end) => FINISHED.map((cells) => [end, cells])))(
      'a chosen song with a finished result keeps it in every file after %s: %s',
      async (end, cells) => {
        const finished = song('A', 2004, cells);
        save(finished);
        save(finished, 'b.csv');
        await start({ aiYears: { A: 1980 } });
        const failed = createGate();

        musicBrainz.searchRecordings = async (_title, _artist, options) => {
          options?.signal?.addEventListener('abort', failed.open);
          await failed.opened;

          throw new Error('bad answer');
        };

        await post('check', { spotifyIds: ['A'] });
        await until(async () => ai.asked.length === 1 && (await job()).providers.ai.state === 'idle');
        const tab = cells.startsWith('to-confirm') ? 'unsure' : 'confirmed';
        expect((await songOf(tab)).map(({ spotifyId }) => spotifyId)).toEqual(['A']);

        if (end === 'a stop') {
          await post('stop');
        } else {
          failed.open();
        }

        expect(await untilIdle()).toMatchObject({ done: 1, left: 0, queued: [], run: { left: 0 } });
        expect([read(), read('b.csv')]).toEqual([finished, finished]);
      },
    );

    it('a chosen song with `pending` gets new answers of both, and the one of AI at once', async () => {
      save(song('A', 2004, 'to-confirm,pending,unknown'));
      await start({ musicBrainzYears: { A: 1975 }, aiYears: { A: 1980 } });
      const held = await answerOnlyAi(aiOnly('A', 1980), 'A', { spotifyIds: ['A'] });
      expect(ai.asked).toEqual([keyOf('A')]);
      held.release();
      expect(await untilIdle()).toMatchObject({ left: 0 });
      expect(read()).toBe(song('A', 2004, 'to-confirm,1975,1980'));
    });
  });

  it('logs a MusicBrainz that fails for long once for each longer wait, not at each try', async () => {
    save(song('A', 2004));
    await start({}, { hasKey: false });

    musicBrainz.searchRecordings = async (_title, _artist, options) => {
      [32, 60, 60, 60, 3_600, 60, 3_600].forEach((seconds) =>
        options?.onRetry?.({ error: new Error('503'), waitMs: seconds * 1_000 }),
      );

      return [];
    };

    await runCheck();
    expect(jest.mocked(console.error).mock.calls).toEqual([
      ['[music-party] MusicBrainz fails, next try in 1 min:', '503'],
      ['[music-party] MusicBrainz fails, next try in 60 min:', '503'],
    ]);
  });

  it('writes the AI answer next to a year that MusicBrainz confirms later', async () => {
    save(song('A', 1973));
    await start({ musicBrainzYears: { A: 1973 }, aiYears: { A: 1980 } });
    const held = holdMusicBrainz('A');
    await post('check');
    await until(async () => (await job()).providers.ai.state === 'idle');
    held.release();
    await untilIdle();
    expect(read()).toBe(song('A', 1973, 'auto-confirmed,,1980'));
  });

  it('changes the year in every file of the song, adds the missing columns and logs each change', async () => {
    const oldHead = 'artist,title,year,spotify\n';
    const oldRow = `Band,A,2004,${link('A')}\n`;
    ['a.csv', 'b.csv'].forEach((name) => writeFileSync(path.join(dir, name), oldHead + oldRow));
    await start({ musicBrainzYears: { A: 1973 }, aiYears: { A: 1973 } });
    const heldAi = holdAi('A');
    await post('check');
    await heldAi.asked;
    await until(async () => (await job()).providers.musicBrainz.state === 'idle');
    heldAi.release();
    await untilIdle();
    const newText = `artist,title,year,spotify,status,proposed_ai\nBand,A,1973,${link('A')},auto-confirmed,1973\n`;
    expect(['a.csv', 'b.csv'].map((name) => readFileSync(path.join(dir, name), 'utf8'))).toEqual([newText, newText]);
    const log = readFileSync(path.join(dir, 'year-changes.log'), 'utf8').trim().split('\n');
    expect(log.map((line) => line.split('\t').slice(1, 5))).toEqual([
      ['year-check', 'a.csv', '2004', '1973'],
      ['year-check', 'b.csv', '2004', '1973'],
    ]);
  });

  it.each([
    ['MusicBrainz answered first: the next check asks AI again', 'ai', ',,', ['A', 'A']],
    ['AI answered first: its answer is in the file already', 'musicBrainz', 'to-confirm,pending,1973', ['A']],
  ] as const)('changes no year when the log cannot be written; %s', async (_, last, cells, asked) => {
    save(song('A', 2004));
    await start({ musicBrainzYears: { A: 1973 }, aiYears: { A: 1973 } });
    mkdirSync(path.join(dir, 'year-changes.log'));
    const held = last === 'ai' ? holdAi('A') : holdMusicBrainz('A');
    const first = last === 'ai' ? 'musicBrainz' : 'ai';
    await post('check');
    await held.asked;
    await until(async () => (await job()).providers[first].state === 'idle');
    held.release();
    expect(await untilIdle()).toMatchObject({ stopped: 'year-not-written', left: 1 });
    expect(read()).toBe(song('A', 2004, cells));
    rmSync(path.join(dir, 'year-changes.log'), { recursive: true });
    expect(await runCheck()).toMatchObject({ stopped: null, left: 0 });
    expect(ai.asked).toEqual(asked.map(keyOf));
    expect(read()).toBe(song('A', 1973, 'auto-confirmed,,1973'));
  });

  it('without a key gives the result of MusicBrainz only, and takes no `to-confirm` song by itself', async () => {
    save(song('A', 2004) + song('B', 1990, 'to-confirm,1980,'));
    await start({ musicBrainzYears: { A: 1973 } }, { hasKey: false });
    expect(await job()).toMatchObject({ left: 1 });
    expect(await runCheck()).toMatchObject({ stopped: null, left: 0 });
    expect(musicBrainz.asked).toEqual([keyOf('A')]);
    expect(read()).toBe(song('A', 2004, 'to-confirm,1973,') + song('B', 1990, 'to-confirm,1980,'));
  });

  it('with a key added later asks only AI about the `to-confirm` songs that AI did not see', async () => {
    save(
      song('A', 2004, 'to-confirm,1973,') +
        song('B', 1990, 'to-confirm,,') +
        song('C', 1990, 'to-confirm,1980,unknown') +
        song('D', 1990, 'confirmed,1980,') +
        song('E', 1990, 'auto-confirmed,,'),
    );
    await start({ aiYears: { A: 1973, B: 1985 } });
    expect(await job()).toMatchObject({ left: 2 });
    expect(await runCheck()).toMatchObject({ stopped: null, left: 0 });
    expect(musicBrainz.asked).toEqual([]);
    expect(ai.asked).toEqual([keyOf('A'), keyOf('B')]);
    expect(read()).toBe(
      song('A', 1973, 'auto-confirmed,,1973') +
        song('B', 1990, 'to-confirm,,1985') +
        song('C', 1990, 'to-confirm,1980,unknown') +
        song('D', 1990, 'confirmed,1980,') +
        song('E', 1990, 'auto-confirmed,,'),
    );
  });

  it('asks AI again about a chosen `to-confirm` song that has an AI answer, and counts it', async () => {
    save(song('A', 2004, 'to-confirm,1973,unknown') + song('B', 1990));
    await start({ musicBrainzYears: { A: 1973 }, aiYears: { A: 1973 } }, { limit: 1 });
    expect(await runCheck(['A', 'B'])).toMatchObject({ stopped: 'ai-limit-reached' });
    expect(ai.asked).toEqual([keyOf('A')]);
    expect(read()).toBe(song('A', 1973, 'auto-confirmed,,1973') + song('B', 1990, 'to-confirm,,'));
  });

  it('goes on without AI at the limit; the next run asks AI about the songs that waited for it', async () => {
    save(
      ids(4)
        .map((id) => song(id, 1990))
        .join(''),
    );
    await start({}, { limit: 2 });
    expect(await runCheck()).toMatchObject({
      stopped: 'ai-limit-reached',
      left: 2,
      queued: [],
      providers: IDLE_PROVIDERS,
    });
    expect(ai.asked).toEqual(['S0', 'S1'].map(keyOf));
    expect(read()).toBe(
      song('S0', 1990, 'to-confirm,,unknown') +
        song('S1', 1990, 'to-confirm,,unknown') +
        song('S2', 1990, 'to-confirm,,') +
        song('S3', 1990, 'to-confirm,,'),
    );
    expect(await runCheck()).toMatchObject({ stopped: null, left: 0 });
    expect(ai.asked).toEqual(ids(4).map(keyOf));
    expect(musicBrainz.asked).toEqual(ids(4).map(keyOf));
  });

  it('does not stop when the last question reaches the limit, or when MusicBrainz confirms the rest', async () => {
    save(song('A', 1990) + song('B', 1990));
    await start({ musicBrainzYears: { B: 1990 } }, { limit: 1 });
    expect(await runCheck()).toMatchObject({ stopped: null, left: 0 });
    expect(ai.asked).toEqual([keyOf('A')]);
  });

  describe('the order of the songs that the host chose', () => {
    const fiveSongs = ['A', 'B', 'C', 'D', 'E'].map((id) => song(id, 1990)).join('');

    it('is the order of the request, not of the file', async () => {
      save(fiveSongs);
      await start({}, { hasKey: false });
      await runCheck(['D', 'A', 'C']);
      expect(musicBrainz.asked).toEqual(['D', 'A', 'C'].map(keyOf));
    });

    it('stays during a run: they go before the rest, and after an earlier choice', async () => {
      save(fiveSongs);
      await start({}, { hasKey: false });
      const held = holdMusicBrainz('A');
      await post('check');
      await held.asked;
      await post('check', { spotifyIds: ['E', 'C'] });
      expect(await job()).toMatchObject({ queued: ['E', 'C', 'B', 'D'], run: { done: 0, left: 5 } });
      await post('check', { spotifyIds: ['D', 'C'] });
      held.release();
      expect(await untilIdle()).toMatchObject({ run: { done: 5, left: 0 } });
      expect(musicBrainz.asked).toEqual(['A', 'E', 'C', 'D', 'B'].map(keyOf));
    });

    it('stays when AI goes on after the limit', async () => {
      save(fiveSongs);
      await start({}, { limit: 1 });
      await runCheck(['D', 'C', 'A']);
      await post('more-ai');
      await untilIdle();
      await post('more-ai');
      await untilIdle();
      expect(ai.asked).toEqual(['D', 'C', 'A'].map(keyOf));
    });
  });

  it('checks a Collection filter in the order of the Song list: by the year of the game, then by title', async () => {
    save(song('D', 1990) + song('C', 1980) + song('B', 1990) + song('A', 1995, 'to-confirm,1970,'));
    await start({});
    await runCheck();
    expect(musicBrainz.asked).toEqual(['C', 'B', 'D'].map(keyOf));
    expect(ai.asked[0]).toBe(keyOf('A'));
  });

  describe('after a server restart during a run', () => {
    let store: KvStore;

    beforeEach(() => {
      store = new KvStore(':memory:');
    });
    afterEach(() => store.close());

    const startServerAgain = async (limit = LIMIT): Promise<void> => {
      await party.stop();
      await start({}, { limit, store });
    };

    const untilResumed = (): Promise<void> => until(async () => (await job()).run.done > 0);

    it('the check goes on with the songs that are left, the chosen ones first', async () => {
      save(['A', 'B', 'C', 'D', 'E'].map((id) => song(id, 1990)).join(''));
      await start({ musicBrainzYears: { A: 1990 } }, { store });
      const [heldMusicBrainz, heldAi] = [holdMusicBrainz('B'), holdAi('A')];
      await post('check');
      await heldMusicBrainz.asked;
      await post('check', { spotifyIds: ['E', 'D'] });
      await startServerAgain();
      await untilResumed();
      expect(await untilIdle()).toMatchObject({ left: 0, run: { done: 4, left: 0 } });
      expect(musicBrainz.asked).toEqual(['E', 'D', 'B', 'C'].map(keyOf));
      heldMusicBrainz.release();
      heldAi.release();
    });

    it('the questions to AI of the first server count for the limit', async () => {
      save(song('A', 1990) + song('B', 1990));
      await start({}, { limit: 1, store });
      const [heldMusicBrainz, heldAi] = [holdMusicBrainz('A'), holdAi('A')];
      await post('check');
      await heldAi.asked;
      await startServerAgain(1);
      await untilResumed();
      expect(await untilIdle()).toMatchObject({ reachedAiLimit: 1 });
      expect(ai.asked).toEqual([]);
      heldMusicBrainz.release();
      heldAi.release();
    });

    it.each(['a stop', 'the end'])('nothing starts when the run ended before it: %s', async (end) => {
      save(song('A', 1990) + song('B', 1990));
      await start({}, { store });
      const held = holdMusicBrainz('A');
      await post('check');
      await held.asked;

      if (end === 'a stop') {
        await post('stop');
      }

      held.release();
      await untilIdle();
      save(song('A', 1990) + song('B', 1990));
      await startServerAgain();
      expect(await job()).toMatchObject({ running: false, left: 2 });
      expect(musicBrainz.asked).toEqual([]);
    });
  });

  it('counts the songs that the host adds during a run to the same run', async () => {
    save(
      ids(3)
        .map((id) => song(id, 1990))
        .join(''),
    );
    await start({}, { limit: 2 });
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { findYear } = ai;

    ai.findYear = async (asked) => {
      await gate;

      return findYear(asked);
    };

    await post('check', { spotifyIds: ['S0'] });
    await post('check', { spotifyIds: ['S1', 'S2'] });
    release();
    expect(await untilIdle()).toMatchObject({ stopped: 'ai-limit-reached' });
    expect(ai.asked).toEqual(['S0', 'S1'].map(keyOf));
  });

  it('goes on without AI when AI does not answer: only the song of the failed question keeps its old status', async () => {
    save(song('A', 1990) + song('B', 1990, 'to-confirm,1980,unknown') + song('C', 1990));
    await start({});
    const { findYear } = ai;

    ai.findYear = async (asked) => {
      if (asked.title === 'B') {
        throw new Error('no credits');
      }

      return findYear(asked);
    };

    expect(await runCheck(['A', 'B', 'C'])).toMatchObject({
      stopped: 'ai-failed',
      queued: [],
      providers: IDLE_PROVIDERS,
    });
    expect(read()).toBe(
      song('A', 1990, 'to-confirm,,unknown') +
        song('B', 1990, 'to-confirm,1980,unknown') +
        song('C', 1990, 'to-confirm,,'),
    );
    expect(jest.mocked(console.error).mock.calls).toEqual([[expect.any(String), 'no credits']]);
  });

  it('logs the messages of the causes of a failed question, and nothing else of the errors', async () => {
    save(song('A', 1990));
    await start({});

    ai.findYear = async () => {
      const cause = Object.assign(new Error('getaddrinfo ENOTFOUND'), { headers: { 'x-api-key': 'secret' } });

      throw new Error('Connection failed', { cause: new TypeError('fetch failed', { cause }) });
    };

    await runCheck();
    expect(jest.mocked(console.error).mock.calls).toEqual([
      [expect.any(String), 'Connection failed: fetch failed: getaddrinfo ENOTFOUND'],
    ]);
  });

  /** Runs `act` while MusicBrainz is asked about A. A question to AI about A gets its answer after `act`. */
  const duringLookUp = (act: () => Promise<unknown>): void => {
    const { searchRecordings } = musicBrainz;
    const { findYear } = ai;
    const [aiAsked, acted] = [createGate(), createGate()];

    ai.findYear = async (asked) => {
      const answer = findYear(asked);
      aiAsked.open();

      if (asked.title === 'A') {
        await acted.opened;
      }

      return answer;
    };

    musicBrainz.searchRecordings = async (title, artist) => {
      if (title === 'A') {
        await aiAsked.opened;
        await act();
        acted.open();
      }

      return searchRecordings(title, artist);
    };
  };

  it('writes nothing about a song that the host confirms while MusicBrainz answers, and goes on', async () => {
    save(song('A', 2004) + song('B', 2004));
    await start({ musicBrainzYears: { A: 1973 }, aiYears: { A: 1973 } });
    duringLookUp(() => setYear(1999));
    expect(await runCheck()).toMatchObject({ stopped: null, left: 0 });
    expect(read()).toBe(song('A', 1999, 'confirmed,,') + song('B', 2004, 'to-confirm,,unknown'));
  });

  it('saves the MusicBrainz year when the host presses stop before AI gets the song; the next run asks AI', async () => {
    save(WAITS_FOR_AI + song('A', 2004) + song('B', 2004));
    await start({ musicBrainzYears: { A: 1973 } });
    const heldAi = holdAi('X');
    duringLookUp(() => post('stop'));
    await post('check');
    await untilRows(WAITS_FOR_AI + song('A', 2004, 'to-confirm,1973,') + song('B', 2004));
    heldAi.release();
    expect(await untilIdle()).toMatchObject({ stopped: null, left: 2 });
    expect(ai.asked).toEqual([keyOf('X')]);
    expect(await runCheck()).toMatchObject({ stopped: null, left: 0 });
    expect(ai.asked).toEqual([keyOf('X'), keyOf('A'), keyOf('B')]);
    expect(musicBrainz.asked).toEqual([keyOf('A'), keyOf('B')]);
  });

  it('starts the limit again for a check that starts after a stop, while the last song is in progress', async () => {
    save(song('A', 2004) + song('B', 2004) + song('C', 2004));
    await start({}, { limit: 1 });
    const { findYear } = ai;

    ai.findYear = async (asked) => {
      if (asked.title === 'A') {
        await post('stop');
        await post('check', { spotifyIds: ['B'] });
      }

      return findYear(asked);
    };

    expect(await runCheck(['A', 'C'])).toMatchObject({ stopped: null, run: { done: 1, left: 0 } });
    expect(ai.asked).toEqual([keyOf('A'), keyOf('B')]);
  });

  it('asks about the songs of a check that starts after a stop, while the last song is in progress', async () => {
    save(song('A', 2004) + song('B', 2004));
    await start({});
    duringLookUp(async () => {
      await post('stop');
      await post('check', { spotifyIds: ['B'] });
    });
    expect(await runCheck(['A'])).toMatchObject({ stopped: null });
    expect(ai.asked).toEqual([keyOf('A'), keyOf('B')]);
  });

  describe('a check that starts right after a stop, while the last song is in progress', () => {
    const once = (act: () => Promise<unknown>): (() => Promise<unknown>) => {
      let isDone = false;

      return async () => {
        if (!isDone) {
          isDone = true;
          await act();
        }
      };
    };

    const stopAndCheck = (body?: object): (() => Promise<unknown>) =>
      once(async () => {
        await post('stop');
        await post('check', body);
      });

    const duringQuestion = (act: () => Promise<unknown>): void => {
      const { findYear } = ai;

      ai.findYear = async (asked) => {
        if (asked.title === 'A') {
          await act();
        }

        return findYear(asked);
      };
    };

    it('asks AI about that song too, with the MusicBrainz year that the stopped run saved', async () => {
      save(WAITS_FOR_AI + song('A', 2004) + song('B', 2004));
      await start({ musicBrainzYears: { A: 1973 }, aiYears: { A: 1973 } });
      const heldAi = holdAi('X');
      duringLookUp(stopAndCheck());
      await post('check');
      await untilRows(WAITS_FOR_AI + song('A', 2004, 'to-confirm,1973,') + song('B', 2004));
      heldAi.release();
      expect(await untilIdle()).toMatchObject({ stopped: null, left: 0, run: { done: 2, left: 0 } });
      expect(musicBrainz.asked).toEqual([keyOf('A'), keyOf('B')]);
      expect(ai.asked).toEqual([keyOf('X'), keyOf('A'), keyOf('B')]);
      expect(read()).toBe(
        song('X', 1990, 'to-confirm,1980,unknown') +
          song('A', 1973, 'auto-confirmed,,1973') +
          song('B', 2004, 'to-confirm,,unknown'),
      );
    });

    it('pays for no second question when the stopped run already asked about that song', async () => {
      save(song('A', 2004) + song('B', 2004));
      await start({ musicBrainzYears: { A: 1973 }, aiYears: { A: 1973 } });
      duringQuestion(stopAndCheck());
      expect(await runCheck()).toMatchObject({ stopped: null, left: 0, run: { done: 1, left: 0 } });
      expect(ai.asked).toEqual([keyOf('A'), keyOf('B')]);
      expect(read()).toBe(song('A', 1973, 'auto-confirmed,,1973') + song('B', 2004, 'to-confirm,,unknown'));
    });

    it('checks that song again when the host chose it', async () => {
      save(song('A', 2004) + song('B', 2004));
      await start({ musicBrainzYears: { A: 1973 } });
      duringLookUp(stopAndCheck({ spotifyIds: ['A'] }));
      expect(await runCheck()).toMatchObject({ stopped: null, left: 1, run: { done: 1, left: 0 } });
      expect(musicBrainz.asked).toEqual([keyOf('A'), keyOf('A')]);
      expect(read()).toBe(song('A', 2004, 'to-confirm,1973,unknown') + song('B', 2004));
    });

    it('starts with a copy step, also when it has nothing else to do', async () => {
      save(song('A', 2004) + song('B', 1980));
      save(song('B', 1980), 'b.csv');
      await start({});
      duringLookUp(
        once(async () => {
          save(song('B', 1970, 'confirmed,,'), 'b.csv');
          await stopAndCheck({ spotifyIds: ['B'] })();
        }),
      );
      expect(await runCheck(['A'])).toMatchObject({ stopped: null, run: { done: 1, left: 0 } });
      expect(read()).toBe(song('A', 2004, 'to-confirm,,unknown') + song('B', 1970, 'confirmed,,'));
      expect(ai.asked).toEqual([keyOf('A')]);
    });

    it('runs also when the last question of the stopped run fails', async () => {
      save(song('A', 2004) + song('B', 2004));
      await start({});
      const stopAndCheckB = stopAndCheck({ spotifyIds: ['B'] });
      duringQuestion(async () => {
        await stopAndCheckB();

        throw new Error('no network');
      });
      expect(await runCheck(['A'])).toMatchObject({ stopped: null, run: { done: 1, left: 0 } });
      expect(read()).toBe(song('A', 2004) + song('B', 2004, 'to-confirm,,unknown'));
    });

    it('leaves out that song when the host confirms its year', async () => {
      save(song('A', 2004) + song('B', 2004));
      await start({ musicBrainzYears: { A: 1973 }, aiYears: { A: 1973 } });
      duringLookUp(async () => {
        await stopAndCheck()();
        await setYear(1999);
      });
      expect(await runCheck()).toMatchObject({ stopped: null, left: 0, run: { done: 1, left: 0 } });
      expect(musicBrainz.asked).toEqual([keyOf('A'), keyOf('B')]);
      expect(ai.asked).toEqual([keyOf('A'), keyOf('B')]);
      expect(read()).toBe(song('A', 1999, 'confirmed,,') + song('B', 2004, 'to-confirm,,unknown'));
    });

    it('is gone after a second stop', async () => {
      save(song('A', 2004) + song('B', 2004));
      await start({});
      duringLookUp(
        once(async () => {
          await stopAndCheck()();
          expect(await job()).toMatchObject({
            providers: { musicBrainz: { current: { spotifyId: 'A' } } },
            queued: ['A', 'B'],
            run: { done: 0, left: 2 },
          });
          await post('stop');
        }),
      );
      expect(await runCheck()).toMatchObject({ stopped: null, left: 1, queued: [] });
      expect(ai.asked).toEqual([keyOf('A')]);
      expect(read()).toBe(song('A', 2004, 'to-confirm,,unknown') + song('B', 2004));
    });
  });

  describe('steps that run at the same time', () => {
    const { readFile, rename, writeFile } = fsPromises;

    const holdNextRead = (): { reached: Promise<void>; release: () => void } => {
      const [reached, held] = [createGate(), createGate()];

      const heldRead = async (...args: Parameters<typeof readFile>) => {
        reached.open();
        await held.opened;

        return readFile(...args);
      };

      jest.spyOn(fsPromises, 'readFile').mockImplementationOnce(heldRead as typeof readFile);

      return { reached: reached.opened, release: held.open };
    };

    const holdNextFileWrite = (): { reached: Promise<void>; release: () => void } => {
      const [reached, held] = [createGate(), createGate()];
      jest.spyOn(fsPromises, 'writeFile').mockImplementationOnce(async (...args) => {
        reached.open();
        await held.opened;

        return writeFile(...args);
      });

      return { reached: reached.opened, release: held.open };
    };

    const whenChecked = (id: string): Promise<void> => {
      const checked = createGate();
      jest.spyOn(fsPromises, 'rename').mockImplementation(async (...args) => {
        await rename(...args);

        if (new RegExp(`/${id},(auto-confirmed|to-confirm),[\\d,]`).test(read())) {
          checked.open();
        }
      });

      return checked.opened;
    };

    const jobOf = async (request: Promise<Response>): Promise<YearCheckStatus> =>
      ((await (await request).json()) as YearsStatus).job;

    it('checks nothing when the host presses stop while the start reads the files; a later start works', async () => {
      save(song('A', 2004) + song('B', 2004));
      await start({});
      const fileRead = holdNextRead();
      const started = jobOf(post('check'));
      await fileRead.reached;
      await post('stop');
      fileRead.release();
      expect(await started).toMatchObject({ running: false, left: 2, queued: [], run: { done: 0, left: 0 } });
      expect(musicBrainz.asked).toEqual([]);

      const lastChecked = whenChecked('B');
      await post('check');
      await lastChecked;
      expect(await job()).toMatchObject({ running: false, stopped: null, left: 0, run: { done: 2, left: 0 } });
      expect(musicBrainz.asked).toEqual([keyOf('A'), keyOf('B')]);
    });

    it('adds no song to a run when the host presses stop while the second start reads the files', async () => {
      save(song('A', 2004) + song('B', 2004));
      await start({});
      const [lookUp, answer] = [createGate(), createGate()];
      duringLookUp(async () => {
        lookUp.open();
        await answer.opened;
      });
      await post('check', { spotifyIds: ['A'] });
      await lookUp.opened;
      const fileRead = holdNextRead();
      const added = jobOf(post('check', { spotifyIds: ['B'] }));
      await fileRead.reached;
      await post('stop');
      fileRead.release();
      expect(await added).toMatchObject({
        providers: { musicBrainz: { current: { spotifyId: 'A' } } },
        queued: [],
        run: { done: 0, left: 1 },
      });

      const lastChecked = whenChecked('A');
      answer.open();
      await lastChecked;
      expect(await job()).toMatchObject({ running: false, stopped: null, left: 1, run: { done: 1, left: 0 } });
      expect(musicBrainz.asked).toEqual([keyOf('A')]);
      expect(read()).toBe(song('A', 2004, 'to-confirm,,unknown') + song('B', 2004));
    });

    it('makes one run of two starts at the same time', async () => {
      save(song('A', 2004) + song('B', 2004));
      await start({});
      const answer = createGate();
      duringLookUp(() => answer.opened);
      const firstRead = holdNextRead();
      const firstStart = post('check');
      await firstRead.reached;
      const secondRead = holdNextRead();
      const secondStart = post('check');
      await secondRead.reached;
      firstRead.release();
      secondRead.release();
      await Promise.all([firstStart, secondStart]);
      expect(await job()).toMatchObject({ running: true, queued: ['B'], run: { done: 0, left: 2 } });

      const lastChecked = whenChecked('B');
      answer.open();
      await lastChecked;
      expect(await job()).toMatchObject({ running: false, stopped: null, left: 0, run: { done: 2, left: 0 } });
      expect(musicBrainz.asked).toEqual([keyOf('A'), keyOf('B')]);
      expect(ai.asked).toEqual([keyOf('A'), keyOf('B')]);
    });

    it('keeps the year that the host confirms through the app while AI answers, and goes on', async () => {
      save(song('A', 2004) + song('B', 2004));
      await start({ musicBrainzYears: { A: 1973 } });
      const [question, answer] = [createGate(), createGate()];
      const { findYear } = ai;

      ai.findYear = async (asked) => {
        if (asked.title !== 'A') {
          return findYear(asked);
        }

        question.open();
        await answer.opened;

        return 1973;
      };

      const lastChecked = whenChecked('B');
      await post('check');
      await question.opened;
      expect((await setYear(2004)).status).toBe(204);
      await until(async () => (await job()).providers.musicBrainz.state === 'idle');
      expect(await job()).toMatchObject({
        providers: { ai: { state: 'asking', current: null } },
        queued: ['B'],
        run: { done: 0, left: 1 },
      });
      answer.open();
      await lastChecked;
      expect(await job()).toMatchObject({ running: false, stopped: null, left: 0, run: { done: 1, left: 0 } });
      expect(read()).toBe(song('A', 2004, 'confirmed,,') + song('B', 2004, 'to-confirm,,unknown'));
    });

    it('leaves out a queued song that left its Collection before its turn', async () => {
      save(song('A', 2004) + song('B', 2004) + song('C', 2004));
      await start({});
      const heldAi = holdAi('A');
      const [lookUp, answer] = [createGate(), createGate()];
      duringLookUp(async () => {
        lookUp.open();
        await answer.opened;
      });
      const lastChecked = whenChecked('C');
      await post('check');
      await Promise.all([lookUp.opened, heldAi.asked]);
      expect(await job()).toMatchObject({ queued: ['B', 'C'] });
      save(song('A', 2004) + song('C', 2004));
      heldAi.release();
      answer.open();
      await lastChecked;
      expect(await job()).toMatchObject({ running: false, stopped: null, left: 0, run: { done: 2, left: 0 } });
      expect(musicBrainz.asked).toEqual([keyOf('A'), keyOf('C')]);
      expect(read()).toBe(song('A', 2004, 'to-confirm,,unknown') + song('C', 2004, 'to-confirm,,unknown'));
    });

    it('asks nothing about a queued song that got a year in the file after the last status', async () => {
      save(song('A', 2004) + song('B', 2004) + song('C', 2004));
      await start({});
      const heldAi = holdAi('A');
      const [lookUp, answer] = [createGate(), createGate()];
      duringLookUp(async () => {
        lookUp.open();
        await answer.opened;
      });
      const lastChecked = whenChecked('C');
      await post('check');
      await Promise.all([lookUp.opened, heldAi.asked]);
      expect((await setYear(1999)).status).toBe(204);
      expect(await job()).toMatchObject({ queued: ['B', 'C'], left: 2 });
      const confirmed = song('A', 1999, 'confirmed,,') + song('B', 1980, 'confirmed,,');
      save(confirmed + song('C', 2004));
      heldAi.release();
      answer.open();
      await lastChecked;
      expect(await job()).toMatchObject({ running: false, stopped: null, left: 0 });
      expect(musicBrainz.asked).toEqual([keyOf('A'), keyOf('C')]);
      expect(ai.asked).toEqual([keyOf('A'), keyOf('C')]);
      expect(read()).toBe(confirmed + song('C', 2004, 'to-confirm,,unknown'));
    });

    it('counts the file that got its year before the write of the next file failed', async () => {
      save(song('A', 2004));
      save(song('A', 2004), 'b.csv');
      await start({});
      duringLookUp(job);
      jest.spyOn(fsPromises, 'rename').mockImplementation((from, to) => {
        if (path.basename(String(to)) === 'b.csv') {
          return Promise.reject(new Error('disk full'));
        }

        return rename(from, to);
      });
      expect(await runCheck()).toMatchObject({ stopped: 'year-not-written', done: 1, left: 1 });
      expect(read()).toBe(song('A', 2004, 'to-confirm,,unknown'));
      expect(read('b.csv')).toBe(song('A', 2004));
    });

    describe('during the first step, which copies years between Collections', () => {
      const COPIED = song('D', 1970, 'confirmed,,');

      const startAndHoldCopy = async (): Promise<() => void> => {
        save(song('A', 2004) + song('B', 2004) + song('C', 2004));
        save(song('D', 1980), 'b.csv');
        save(COPIED, 'c.csv');
        await start({ musicBrainzYears: { A: 1973, B: 1973 } });
        const copy = holdNextFileWrite();
        await post('check');
        await copy.reached;
        expect(await job()).toMatchObject({ queued: ['B', 'C'], run: { done: 0, left: 4 } });

        return copy.release;
      };

      it('a stop drops the queue; the copy ends and the first song gets its MusicBrainz result', async () => {
        const releaseCopy = await startAndHoldCopy();
        const lastChecked = whenChecked('A');
        await post('stop');
        releaseCopy();
        await lastChecked;
        expect(await job()).toMatchObject({ running: false, stopped: null, left: 3, run: { done: 2, left: 0 } });
        expect(musicBrainz.asked).toEqual([keyOf('A')]);
        expect(ai.asked).toEqual([]);
        expect(read()).toBe(song('A', 2004, 'to-confirm,1973,') + song('B', 2004) + song('C', 2004));
        expect(read('b.csv')).toBe(COPIED);
      });

      it.each([
        ['the first song', 'A', 'B'],
        ['a queued song', 'B', 'A'],
      ])('a confirmed year of %s stays', async (_, confirmedId, otherId) => {
        const releaseCopy = await startAndHoldCopy();
        const lastChecked = whenChecked('C');
        const confirmed = party.put(`/api/host/songs/${confirmedId}/year`, { year: 1999 });
        const { searchRecordings } = musicBrainz;

        musicBrainz.searchRecordings = async (title, artist) => {
          await confirmed;

          return searchRecordings(title, artist);
        };

        releaseCopy();
        expect((await confirmed).status).toBe(204);
        await lastChecked;
        expect(await job()).toMatchObject({ running: false, stopped: null, left: 0, run: { done: 3, left: 0 } });
        expect(ai.asked).toEqual(expect.arrayContaining([keyOf(otherId), keyOf('C')]));
        const rows = {
          [confirmedId]: song(confirmedId, 1999, 'confirmed,,'),
          [otherId]: song(otherId, 2004, 'to-confirm,1973,unknown'),
        };
        expect(read()).toBe(rows.A + rows.B + song('C', 2004, 'to-confirm,,unknown'));
        expect(read('b.csv')).toBe(COPIED);
      });
    });
  });

  describe('MusicBrainz and AI do not wait for each other', () => {
    const saved = (id: string, cells: string): string => song(id, 1990, cells);

    const failMusicBrainz = (id: string): void => {
      const { searchRecordings } = musicBrainz;

      musicBrainz.searchRecordings = async (title, artist) => {
        if (title === id) {
          throw new Error('bad answer');
        }

        return searchRecordings(title, artist);
      };
    };

    const failAi = (id: string): void => {
      const { findYear } = ai;

      ai.findYear = async (asked) => {
        if (asked.title === id) {
          throw new Error('no credits');
        }

        return findYear(asked);
      };
    };

    /** MusicBrainz fails, and waits for a new try until the check ends the wait. */
    const keepMusicBrainzBusy = (): void => {
      musicBrainz.searchRecordings = async (_title, _artist, options) => {
        options?.onRetry?.({ error: new Error('503'), waitMs: 1_000 });

        return new Promise((_, reject) => {
          const end = (): void => reject(new DOMException('stopped', 'AbortError'));
          options?.signal?.addEventListener('abort', end);

          if (options?.signal?.aborted) {
            end();
          }
        });
      };
    };

    it('AI confirms songs, and they are saved, while MusicBrainz is busy; then the run ends by itself', async () => {
      save(song('A', 1990) + song('B', 1990));
      await start({ aiYears: { A: 1990, B: 1990 } });
      keepMusicBrainzBusy();
      const held = holdAi('B');
      await post('check');
      await untilRows(saved('A', 'auto-confirmed,,1990') + song('B', 1990));
      expect(await job()).toMatchObject({
        running: true,
        providers: { musicBrainz: { state: 'retrying' }, ai: { state: 'asking', current: { spotifyId: 'B' } } },
        run: { done: 1, left: 1 },
      });
      held.release();
      expect(await untilIdle()).toMatchObject({ stopped: null, left: 0, run: { done: 2, left: 0 } });
    });

    it('MusicBrainz goes through the other songs while AI is slow', async () => {
      save(song('A', 1990) + song('B', 1990) + song('C', 1990));
      await start({ musicBrainzYears: { A: 1970, B: 1990, C: 1990 } });
      const held = holdAi('A');
      await post('check');
      await untilRows(song('A', 1990) + saved('B', 'auto-confirmed,,') + saved('C', 'auto-confirmed,,'));
      held.release();
      expect(await untilIdle()).toMatchObject({ stopped: null, left: 0 });
      expect(ai.asked).toEqual([keyOf('A')]);
      expect(read()).toBe(
        saved('A', 'to-confirm,1970,unknown') + saved('B', 'auto-confirmed,,') + saved('C', 'auto-confirmed,,'),
      );
    });

    it('AI gets first the songs that MusicBrainz did not confirm, and no song that it confirmed', async () => {
      save(WAITS_FOR_AI + song('A', 1990) + song('B', 1990) + song('C', 1990) + song('D', 1990));
      await start({ musicBrainzYears: { A: 1990, C: 1970, D: 1970 } });
      const [heldAi, heldMusicBrainz] = [holdAi('X'), holdMusicBrainz('B')];
      await post('check');
      await heldMusicBrainz.asked;
      heldAi.release();
      await until(() => ai.asked.length === 4);
      expect(ai.asked).toEqual(['X', 'B', 'C', 'D'].map(keyOf));
      heldMusicBrainz.release();
      await untilIdle();
      expect(ai.asked).toEqual(['X', 'B', 'C', 'D'].map(keyOf));
    });

    it('AI leaves out a song that MusicBrainz did not answer yet while another one waits for AI', async () => {
      save(WAITS_FOR_AI + song('A', 1990) + song('B', 1990, 'to-confirm,1985,') + song('C', 1990));
      await start({});
      const [heldAi, heldMusicBrainz] = [holdAi('X'), holdMusicBrainz('A')];
      await post('check');
      await heldMusicBrainz.asked;
      heldAi.release();
      await until(() => ai.asked.length === 4);
      expect(ai.asked).toEqual(['X', 'B', 'A', 'C'].map(keyOf));
      heldMusicBrainz.release();
      expect(await untilIdle()).toMatchObject({ stopped: null, left: 0 });
    });

    it('MusicBrainz goes on after an AI error, and confirms also the song of the failed question', async () => {
      save(song('A', 1990) + song('B', 1990) + song('C', 1990));
      await start({ musicBrainzYears: { A: 1990, C: 1990 } });
      failAi('A');
      const held = holdMusicBrainz('A');
      await post('check');
      await until(async () => (await job()).stopped === 'ai-failed');
      expect((await job()).running).toBe(true);
      held.release();
      expect(await untilIdle()).toMatchObject({ stopped: 'ai-failed', left: 1, run: { done: 3, left: 0 } });
      expect(read()).toBe(saved('A', 'auto-confirmed,,') + saved('B', 'to-confirm,,') + saved('C', 'auto-confirmed,,'));
    });

    it('AI goes on after a MusicBrainz error, and the next run uses its answers with no second question', async () => {
      save(song('A', 1990) + song('B', 1990) + song('C', 1990));
      await start({ musicBrainzYears: { C: 1970 }, aiYears: { A: 1990, B: 1980, C: 1970 } });
      const { searchRecordings } = musicBrainz;
      failMusicBrainz('A');
      const held = holdAi('A');
      await post('check');
      await until(async () => (await job()).stopped === 'look-up-failed');
      held.release();
      expect(await untilIdle()).toMatchObject({ stopped: 'look-up-failed', left: 2, run: { done: 3, left: 0 } });
      expect(read()).toBe(
        saved('A', 'auto-confirmed,,1990') +
          saved('B', 'to-confirm,pending,1980') +
          saved('C', 'to-confirm,pending,1970'),
      );
      musicBrainz.searchRecordings = searchRecordings;
      expect(await runCheck()).toMatchObject({ stopped: null, left: 0 });
      expect(ai.asked).toEqual(['A', 'B', 'C'].map(keyOf));
      expect(read()).toBe(
        saved('A', 'auto-confirmed,,1990') + saved('B', 'to-confirm,,1980') + song('C', 1970, 'auto-confirmed,,1970'),
      );
    });

    it('asks AI again when the host chose the song, or when its year in the file changed', async () => {
      save(song('A', 1990) + song('B', 1990));
      await start({ aiYears: { A: 1980, B: 1980 } });
      const { searchRecordings } = musicBrainz;
      failMusicBrainz('A');
      await runCheck();
      musicBrainz.searchRecordings = searchRecordings;
      save(song('A', 1990) + song('B', 1995));
      await runCheck(['A']);
      await runCheck();
      expect(ai.asked).toEqual(['A', 'B', 'A', 'B'].map(keyOf));
    });

    it('reports the first reason and logs both when both providers fail', async () => {
      save(song('A', 1990) + song('B', 1990));
      await start({});
      failAi('A');
      const held = holdMusicBrainz('A');
      failMusicBrainz('B');
      await post('check');
      await until(async () => (await job()).stopped === 'ai-failed');
      held.release();
      expect(await untilIdle()).toMatchObject({ stopped: 'ai-failed', left: 2 });
      expect(jest.mocked(console.error).mock.calls.map(([, message]) => message)).toEqual(['no credits', 'bad answer']);
      expect(read()).toBe(song('A', 1990) + song('B', 1990));
    });

    it('a write error stops both, also a MusicBrainz that waits for a new try', async () => {
      save(WAITS_FOR_AI + song('A', 1990) + song('B', 1990));
      await start({ aiYears: { X: 1990 } });
      keepMusicBrainzBusy();
      const held = holdAi('X');
      await post('check');
      await held.asked;
      await until(async () => (await job()).providers.musicBrainz.state === 'retrying');
      jest.spyOn(fsPromises, 'rename').mockRejectedValue(new Error('disk full'));
      held.release();
      expect(await untilIdle()).toMatchObject({ stopped: 'year-not-written', left: 3, queued: [] });
      expect(ai.asked).toEqual([keyOf('X')]);
    });

    it('stop: both requests in progress give their results, and no new one starts', async () => {
      save(WAITS_FOR_AI + song('A', 1990) + song('B', 1990) + song('C', 1990));
      await start({ musicBrainzYears: { A: 1970, B: 1980 }, aiYears: { X: 1980 } });
      const [heldMusicBrainz, heldAi] = [holdMusicBrainz('B'), holdAi('X')];
      await post('check');
      await Promise.all([heldMusicBrainz.asked, heldAi.asked]);
      await post('stop');
      await untilRows(WAITS_FOR_AI + saved('A', 'to-confirm,1970,') + song('B', 1990) + song('C', 1990));
      expect(await job()).toMatchObject({ running: true, queued: [] });
      heldMusicBrainz.release();
      heldAi.release();
      expect(await untilIdle()).toMatchObject({ stopped: null, left: 3 });
      expect([musicBrainz.asked, ai.asked]).toEqual([['A', 'B'].map(keyOf), [keyOf('X')]]);
      expect(read()).toBe(
        song('X', 1980, 'auto-confirmed,,1980') +
          saved('A', 'to-confirm,1970,') +
          saved('B', 'to-confirm,1980,') +
          song('C', 1990),
      );
    });

    it('a run after a stop pays for no second question about a song that MusicBrainz did not answer', async () => {
      save(song('A', 1990));
      await start({ aiYears: { A: 1980 } });
      const { searchRecordings } = musicBrainz;
      keepMusicBrainzBusy();
      const held = holdAi('A');
      await post('check');
      await held.asked;
      await post('stop');
      await post('check');
      musicBrainz.searchRecordings = searchRecordings;
      held.release();
      expect(await untilIdle()).toMatchObject({ stopped: null, left: 0, run: { done: 1, left: 0 } });
      expect(ai.asked).toEqual([keyOf('A')]);
      expect(read()).toBe(saved('A', 'to-confirm,,1980'));
    });

    it('writes nothing over a year that the host confirms while both are asked about the song', async () => {
      save(song('A', 1990));
      await start({ musicBrainzYears: { A: 1980 }, aiYears: { A: 1980 } });
      const [heldMusicBrainz, heldAi] = [holdMusicBrainz('A'), holdAi('A')];
      await post('check');
      await Promise.all([heldMusicBrainz.asked, heldAi.asked]);
      await setYear(1999);
      expect(await job()).toMatchObject({
        providers: { musicBrainz: { current: null }, ai: { current: null } },
        run: { done: 0, left: 0 },
      });
      heldMusicBrainz.release();
      heldAi.release();
      expect(await untilIdle()).toMatchObject({ stopped: null, left: 0 });
      expect(read()).toBe(song('A', 1999, 'confirmed,,'));
    });

    it('takes a song that the host adds while only AI still works', async () => {
      save(song('A', 1990) + song('B', 1990));
      await start({ musicBrainzYears: { B: 1990 } });
      const held = holdAi('A');
      await post('check', { spotifyIds: ['A'] });
      await held.asked;
      await until(async () => (await job()).providers.musicBrainz.state === 'idle');
      await post('check', { spotifyIds: ['B'] });
      await untilRows(song('A', 1990) + saved('B', 'auto-confirmed,,'));
      held.release();
      expect(await untilIdle()).toMatchObject({ stopped: null, run: { done: 2, left: 0 } });
    });

    describe('at the limit of questions the host can allow more', () => {
      const askMore = (): Promise<Response> => post('more-ai');

      it('during the run: AI asks about the songs that it missed, and each song counts once', async () => {
        save(song('A', 1990) + song('B', 1990) + song('C', 1990));
        await start({ aiYears: { B: 1990 } }, { limit: 1 });
        const held = holdMusicBrainz('C');
        await post('check');
        await held.asked;
        await untilRows(saved('A', 'to-confirm,,unknown') + saved('B', 'to-confirm,,') + song('C', 1990));
        await until(async () => (await job()).run.done === 2);
        expect(await job()).toMatchObject({ running: true, stopped: 'ai-limit-reached', reachedAiLimit: 1 });
        await askMore();
        await untilRows(saved('A', 'to-confirm,,unknown') + saved('B', 'auto-confirmed,,1990') + song('C', 1990));
        await until(async () => (await job()).reachedAiLimit === 1);
        expect(await job()).toMatchObject({ stopped: null, reachedAiLimit: 1, run: { done: 2, left: 1 } });
        await askMore();
        held.release();
        expect(await untilIdle()).toMatchObject({ stopped: null, reachedAiLimit: null, run: { done: 3, left: 0 } });
        expect(ai.asked).toEqual(['A', 'B', 'C'].map(keyOf));
      });

      it('during the run: AI asks first about the chosen songs that kept their finished result', async () => {
        save(['X', 'A', 'C', 'B'].map((id) => song(id, 1990, 'auto-confirmed,,')).join(''));
        await start({ musicBrainzYears: { A: 1973, C: 1974 }, aiYears: { A: 1973, C: 1980 } }, { limit: 1 });
        const held = holdMusicBrainz('B');
        await post('check', { spotifyIds: ['X', 'A', 'C', 'B'] });
        await held.asked;
        await until(async () => (await job()).run.done === 3);
        await askMore();
        await until(async () => (await job()).reachedAiLimit === 1);
        expect(ai.asked).toEqual(['X', 'A'].map(keyOf));
        await askMore();
        await until(() => ai.asked.length === 3);
        held.release();
        expect(await untilIdle()).toMatchObject({ run: { done: 4, left: 0 } });
        expect(ai.asked).toEqual(['X', 'A', 'C'].map(keyOf));
        expect(musicBrainz.asked).toEqual(['X', 'A', 'C', 'B'].map(keyOf));
        expect(read()).toBe(
          saved('X', 'to-confirm,,unknown') +
            song('A', 1973, 'auto-confirmed,,1973') +
            saved('C', 'to-confirm,1974,1980') +
            saved('B', 'auto-confirmed,,'),
        );
      });

      it('asks the host also while MusicBrainz is busy, and AI goes on', async () => {
        save(song('A', 1990) + song('B', 1990));
        await start({ aiYears: { A: 1990, B: 1990 } }, { limit: 1 });
        keepMusicBrainzBusy();
        await post('check');
        await until(async () => (await job()).reachedAiLimit === 1);
        expect(await job()).toMatchObject({ running: true, stopped: null, providers: { ai: { state: 'idle' } } });
        await askMore();
        expect(await untilIdle()).toMatchObject({ stopped: null, reachedAiLimit: null, left: 0 });
        expect(ai.asked).toEqual(['A', 'B'].map(keyOf));
      });

      it('after the run: only AI is asked, and only about the songs that it missed', async () => {
        save(song('A', 1990) + song('B', 1990) + song('C', 1990));
        await start({}, { limit: 1 });
        expect(await runCheck(['A', 'B'])).toMatchObject({ stopped: 'ai-limit-reached', reachedAiLimit: 1 });
        await askMore();
        expect(await untilIdle()).toMatchObject({ stopped: null, reachedAiLimit: null, left: 1 });
        expect([musicBrainz.asked, ai.asked]).toEqual([['A', 'B'].map(keyOf), ['A', 'B'].map(keyOf)]);
      });

      it('does not ask the host when they confirmed the only song that AI missed', async () => {
        save(song('A', 1990));
        await start({}, { limit: 1 });
        save(song('B', 1980) + song('A', 1990));
        expect(await runCheck()).toMatchObject({ reachedAiLimit: 1 });
        await setYear(1990);
        expect(await job()).toMatchObject({ reachedAiLimit: null });
      });

      it.each([
        ['the limit is not reached', 5],
        ['the limit is 0', 0],
      ])('does nothing when %s', async (_, limit) => {
        save(song('A', 1990));
        await start({}, { limit });
        expect(await runCheck()).toMatchObject({ reachedAiLimit: null });
        const asked = [...ai.asked];
        await askMore();
        expect(await untilIdle()).toMatchObject({ reachedAiLimit: null });
        expect(ai.asked).toEqual(asked);
      });
    });

    it.each([true, false])(
      'an old `to-confirm` song whose AI answer is its year is confirmed with no request (API key: %s)',
      async (hasKey) => {
        save(song('A', 1990, 'to-confirm,1973,1990') + song('B', 1990, 'to-confirm,1973,1980'));
        await start({}, { hasKey });
        expect(await job()).toMatchObject({ left: 1 });
        expect(await runCheck()).toMatchObject({ stopped: null, left: 0, run: { done: 1, left: 0 } });
        expect([musicBrainz.asked, ai.asked]).toEqual([[], []]);
        expect(read()).toBe(saved('A', 'auto-confirmed,,1990') + saved('B', 'to-confirm,1973,1980'));
      },
    );
  });

  const unsureSongs = async (): Promise<SongRow[]> =>
    ((await (await fetch(hostUrl('songs?collection=all&tab=unsure'))).json()) as SongsPage).items;

  it('gives the TV every `to-confirm` song with both proposals', async () => {
    save(
      song('A', 1990, 'to-confirm,1973,1980') +
        song('B', 1991, 'to-confirm,,unknown') +
        song('C', 1992, 'to-confirm,1985,') +
        song('D', 1993, 'auto-confirmed,,1993') +
        song('E', 1994, 'confirmed,1980,1981') +
        song('F', 1995),
    );
    await start({});
    expect(
      (await unsureSongs()).map(({ spotifyId, proposedMusicBrainz, proposedAi }) => [
        spotifyId,
        proposedMusicBrainz,
        proposedAi,
      ]),
    ).toEqual([
      ['A', 1973, 1980],
      ['C', 1985, undefined],
      ['B', undefined, 'unknown'],
    ]);
  });

  it.each([
    ['with a key: also the ones that AI did not see', true, 2, [keyOf('A'), keyOf('C')], 1],
    ['without a key: only the ones without a status', false, 1, [], 0],
  ])('checks the songs of one Collection %s', async (_, hasKey, toCheck, askedAi, leftInAll) => {
    save(song('A', 1990, 'to-confirm,1973,') + song('B', 1990, 'to-confirm,1973,unknown') + song('C', 1990));
    save(song('D', 1990, 'to-confirm,1973,'), 'b.csv');
    await start({}, { hasKey });
    const page = (await (await fetch(hostUrl('songs?collection=a'))).json()) as SongsPage;
    expect(page.toCheck).toBe(toCheck);
    await post('check', { collection: 'a' });
    expect(await untilIdle()).toMatchObject({ stopped: null, left: leftInAll, run: { done: toCheck, left: 0 } });
    expect(ai.asked).toEqual(askedAi);
    expect(musicBrainz.asked).toEqual([keyOf('C')]);
  });

  it('keeps the AI year that the host chose after a second start on the same folder', async () => {
    save(song('A', 2004));
    await start({ musicBrainzYears: { A: 1973 }, aiYears: { A: 1980 } });
    await runCheck();
    expect((await unsureSongs()).map(({ spotifyId }) => spotifyId)).toEqual(['A']);
    const chosen = await setYear(1980);
    expect(chosen.status).toBe(204);

    await party.stop();
    await start({ musicBrainzYears: { A: 1973 }, aiYears: { A: 1980 } });
    const all = (await (await fetch(hostUrl('songs?collection=all'))).json()) as SongsPage;
    expect(all).toMatchObject({
      tabCounts: { unsure: 0 },
      items: [{ spotifyId: 'A', year: 1980, source: 'confirmed', unsure: false }],
    });
    expect(await runCheck()).toMatchObject({ stopped: null, left: 0 });
    expect(ai.asked).toEqual([]);
    expect(read()).toBe(song('A', 1980, 'confirmed,1973,1980'));
  });

  it('asks one question at a time', async () => {
    save(
      ids(3)
        .map((id) => song(id, 1990))
        .join(''),
    );
    await start({});
    let open = 0;
    let mostOpen = 0;

    ai.findYear = async () => {
      open += 1;
      mostOpen = Math.max(mostOpen, open);
      await new Promise((resolve) => setTimeout(resolve, 5));
      open -= 1;

      return 'unknown';
    };

    await runCheck();
    expect(mostOpen).toBe(1);
  });

  it('keeps a year that the host confirms while AI answers', async () => {
    save(song('A', 2004));
    await start({ musicBrainzYears: { A: 1973 } });

    ai.findYear = async () => {
      save(song('A', 1999, 'confirmed,,'));

      return 1973;
    };

    expect(await runCheck()).toMatchObject({ stopped: null });
    expect(read()).toBe(song('A', 1999, 'confirmed,,'));
  });

  it('reports a failed check to error tracking, with the messages of the error only', async () => {
    save(song('A', 2004));
    await start({ musicBrainzYears: { A: 1973 } });
    const failure = Object.assign(new Error('401 bad key'), { headers: { 'x-api-key': 'secret' } });
    ai.findYear = () => Promise.reject(failure);
    await runCheck();
    expect(jest.mocked(captureError).mock.calls).toEqual([
      [new Error('Year check stopped: ai-failed'), { reason: 'ai-failed', cause: '401 bad key', spotifyId: 'A' }],
    ]);
  });

  it('does not report the limit of AI questions', async () => {
    save(song('A', 2004));
    await start({ musicBrainzYears: { A: 1973 } }, { limit: 0 });
    expect(await runCheck()).toMatchObject({ stopped: 'ai-limit-reached' });
    expect(captureError).not.toHaveBeenCalled();
  });

  it('says that MusicBrainz is busy until the look-up ends', async () => {
    save(song('A', 2004));
    await start({});
    const seen: boolean[] = [];

    musicBrainz.searchRecordings = async (_title, _artist, options) => {
      options?.onRetry?.({ error: new Error('503'), waitMs: 1_000 });
      seen.push((await job()).providers.musicBrainz.state === 'retrying');

      return [];
    };

    expect(await runCheck()).toMatchObject({ providers: IDLE_PROVIDERS });
    expect(seen).toEqual([true]);
  });

  it('names the song of each provider while both are asked', async () => {
    save(WAITS_FOR_AI + song('A', 2004) + song('B', 2004));
    await start({});
    const [heldMusicBrainz, heldAi] = [holdMusicBrainz('A'), holdAi('X')];
    await post('check');
    await Promise.all([heldMusicBrainz.asked, heldAi.asked]);
    expect(await job()).toMatchObject({
      providers: {
        musicBrainz: { state: 'asking', current: { spotifyId: 'A', title: 'A', artist: 'Band' } },
        ai: { state: 'asking', current: { spotifyId: 'X', title: 'X', artist: 'Band' } },
      },
      queued: ['B'],
      run: { done: 0, left: 3 },
    });
    heldMusicBrainz.release();
    heldAi.release();
    expect(await untilIdle()).toMatchObject({ providers: IDLE_PROVIDERS, run: { done: 3, left: 0 } });
  });

  it.each([
    ['both', ',,', 'asking'],
    ['only AI', 'to-confirm,1973,', 'idle'],
  ])('names the first providers in the answer to the start: %s', async (_, cells, musicBrainzState) => {
    save(song('A', 2004, cells));
    await start({});
    const held = holdAi('A');
    expect(((await (await post('check')).json()) as YearsStatus).job).toMatchObject({
      running: true,
      providers: { musicBrainz: { state: musicBrainzState }, ai: { state: 'asking' } },
    });
    held.release();
    await untilIdle();
  });

  it.each([
    ['on', { hasKey: true, hostKey: 'secret' }],
    ['no-api-key', { hasKey: false, hostKey: 'secret' }],
    ['no-host-key', { hasKey: false }],
  ])('says if AI is on: %s', async (state, options) => {
    await start({}, options);
    const res = await fetch(hostUrl('years'), { headers: { Cookie: 'mp_host_key=secret' } });
    expect(await res.json()).toMatchObject({ ai: state });
  });
});
