import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { tmpdir } from 'os';
import path from 'path';

import type { SongRow, SongsPage } from '../../shared/songs';
import type { AiAnswer, YearCheckStatus, YearsStatus } from '../../shared/years';
import { createApp, stopApp } from '../app';
import { KvStore } from '../core';
import { captureError } from '../core/errorTracking';
import { createFakeAiYears } from './fakeAiYears';
import { createFakeMusicBrainz } from './fakeMusicBrainz';

jest.mock('../core/errorTracking', () => ({
  ...jest.requireActual<object>('../core/errorTracking'),
  captureError: jest.fn(),
}));

const HEAD = 'artist,title,year,spotify,status,proposed_musicbrainz,proposed_ai\n';
const LIMIT = 100;
const link = (id: string): string => `https://open.spotify.com/track/${id}`;
const song = (id: string, year: number, cells = ',,'): string => `Band,${id},${year},${link(id)},${cells}\n`;
const keyOf = (id: string): string => `${id}|Band`;
const ids = (count: number): string[] => Array.from({ length: count }, (_, index) => `S${index}`);

describe('the AI second opinion of the Year check', () => {
  let dir: string;
  let store: KvStore;
  let app: ReturnType<typeof createApp>;
  let server: Server;
  let url: string;
  let musicBrainz: ReturnType<typeof createFakeMusicBrainz>;
  let ai: ReturnType<typeof createFakeAiYears>;

  const stop = async (): Promise<void> => {
    stopApp(app);
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  };

  type Found = { musicBrainzYears?: Record<string, number>; aiYears?: Record<string, AiAnswer> };

  const start = async (
    { musicBrainzYears = {}, aiYears = {} }: Found,
    options: { hasKey?: boolean; limit?: number; hostKey?: string } = {},
  ): Promise<void> => {
    const { hasKey = true, limit = LIMIT, hostKey } = options;
    musicBrainz = createFakeMusicBrainz(
      Object.fromEntries(
        Object.entries(musicBrainzYears).map(([id, year]) => [
          keyOf(id),
          [{ title: id, artist: 'Band', score: 100, year }],
        ]),
      ),
    );
    ai = createFakeAiYears(Object.fromEntries(Object.entries(aiYears).map(([id, year]) => [keyOf(id), year])));
    app = createApp({
      store,
      rootDir: path.join(__dirname, '../..'),
      version: 'test',
      pageAssets: () => ({ js: '/x.js', css: [] }),
      collectionsDir: dir,
      hostKey,
      musicBrainz,
      yearAi: hasKey ? { client: ai, limit } : undefined,
    });
    server = await new Promise<Server>((resolve) => {
      const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
    });
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/host/years`;
  };

  const post = (route: string, body: object = {}): Promise<Response> =>
    fetch(`${url}/${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  const job = async (): Promise<YearCheckStatus> => ((await (await fetch(url)).json()) as YearsStatus).job;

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

  const save = (rows: string, name = 'a.csv'): void => writeFileSync(path.join(dir, name), HEAD + rows);
  const read = (name = 'a.csv'): string => readFileSync(path.join(dir, name), 'utf8').replace(HEAD, '');

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'ai-years-'));
    store = new KvStore(':memory:');
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.mocked(captureError).mockClear();
  });
  afterEach(async () => {
    await stop();
    jest.restoreAllMocks();
    rmSync(dir, { recursive: true });
  });

  it.each<[string, Found, string]>([
    [
      'agrees with MusicBrainz: the year changes',
      { musicBrainzYears: { A: 1973 }, aiYears: { A: 1973 } },
      song('A', 1973, 'auto-confirmed,,1973'),
    ],
    [
      'agrees with a MusicBrainz year with a doubt, a later one',
      { musicBrainzYears: { A: 2010 }, aiYears: { A: 2010 } },
      song('A', 2010, 'auto-confirmed,,2010'),
    ],
    [
      'gives a third year',
      { musicBrainzYears: { A: 1973 }, aiYears: { A: 1980 } },
      song('A', 2004, 'to-confirm,1973,1980'),
    ],
    [
      'gives the year of the song, but MusicBrainz another one',
      { musicBrainzYears: { A: 1973 }, aiYears: { A: 2004 } },
      song('A', 2004, 'to-confirm,1973,2004'),
    ],
    ['gives no year', { musicBrainzYears: { A: 1973 } }, song('A', 2004, 'to-confirm,1973,unknown')],
    ['gives a year, but MusicBrainz has no match', { aiYears: { A: 1973 } }, song('A', 2004, 'to-confirm,,1973')],
    [
      'gives the year of the song, but MusicBrainz has no match',
      { aiYears: { A: 2004 } },
      song('A', 2004, 'to-confirm,,2004'),
    ],
    ['gives no year, and MusicBrainz has no match', {}, song('A', 2004, 'to-confirm,,unknown')],
  ])('AI %s', async (_, found, expected) => {
    save(song('A', 2004));
    await start(found);
    expect(await runCheck()).toMatchObject({ stopped: null, left: 0 });
    expect(ai.asked).toEqual([keyOf('A')]);
    expect(read()).toBe(expected);
  });

  it('does not ask AI about a song whose year MusicBrainz confirms', async () => {
    save(song('A', 1973));
    await start({ musicBrainzYears: { A: 1973 }, aiYears: { A: 1980 } });
    await runCheck();
    expect(ai.asked).toEqual([]);
    expect(read()).toBe(song('A', 1973, 'auto-confirmed,,'));
  });

  it('changes the year in every file of the song, adds the missing columns and logs each change', async () => {
    const oldHead = 'artist,title,year,spotify\n';
    const oldRow = `Band,A,2004,${link('A')}\n`;
    ['a.csv', 'b.csv'].forEach((name) => writeFileSync(path.join(dir, name), oldHead + oldRow));
    await start({ musicBrainzYears: { A: 1973 }, aiYears: { A: 1973 } });
    await runCheck();
    const newText = `artist,title,year,spotify,status,proposed_ai\nBand,A,1973,${link('A')},auto-confirmed,1973\n`;
    expect(['a.csv', 'b.csv'].map((name) => readFileSync(path.join(dir, name), 'utf8'))).toEqual([newText, newText]);
    const log = readFileSync(path.join(dir, 'year-changes.log'), 'utf8').trim().split('\n');
    expect(log.map((line) => line.split('\t').slice(1, 5))).toEqual([
      ['year-check', 'a.csv', '2004', '1973'],
      ['year-check', 'b.csv', '2004', '1973'],
    ]);
  });

  it('changes no year when the log cannot be written, and the next check asks AI again', async () => {
    save(song('A', 2004));
    await start({ musicBrainzYears: { A: 1973 }, aiYears: { A: 1973 } });
    mkdirSync(path.join(dir, 'year-changes.log'));
    expect(await runCheck()).toMatchObject({ stopped: 'year-not-written', left: 1 });
    expect(read()).toBe(song('A', 2004));
    rmSync(path.join(dir, 'year-changes.log'), { recursive: true });
    expect(await runCheck()).toMatchObject({ stopped: null, left: 0 });
    expect(ai.asked).toEqual([keyOf('A'), keyOf('A')]);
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

  it('stops at the limit; the next run goes on with the song that waited for AI', async () => {
    save(
      ids(4)
        .map((id) => song(id, 1990))
        .join(''),
    );
    await start({}, { limit: 2 });
    expect(await runCheck()).toMatchObject({ stopped: 'ai-limit-reached', left: 2, queued: [], current: null });
    expect(ai.asked).toEqual(['S0', 'S1'].map(keyOf));
    expect(read()).toBe(
      song('S0', 1990, 'to-confirm,,unknown') +
        song('S1', 1990, 'to-confirm,,unknown') +
        song('S2', 1990, 'to-confirm,,') +
        song('S3', 1990),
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

  it('stops when AI does not answer: the saved songs stay, the failed one keeps its old status', async () => {
    save(song('A', 1990) + song('B', 1990, 'to-confirm,1980,unknown') + song('C', 1990));
    await start({});
    const { findYear } = ai;

    ai.findYear = async (asked) => {
      if (asked.title === 'B') {
        throw new Error('no credits');
      }

      return findYear(asked);
    };

    expect(await runCheck(['A', 'B', 'C'])).toMatchObject({ stopped: 'ai-failed', queued: [], current: null });
    expect(read()).toBe(
      song('A', 1990, 'to-confirm,,unknown') + song('B', 1990, 'to-confirm,1980,unknown') + song('C', 1990),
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

  const duringLookUp = (act: () => Promise<unknown>): void => {
    const { searchRecordings } = musicBrainz;

    musicBrainz.searchRecordings = async (title, artist) => {
      if (title === 'A') {
        await act();
      }

      return searchRecordings(title, artist);
    };
  };

  it('asks nothing about a song that the host confirms while MusicBrainz answers, and goes on', async () => {
    save(song('A', 2004) + song('B', 2004));
    await start({ musicBrainzYears: { A: 1973 }, aiYears: { A: 1973 } });
    duringLookUp(() =>
      fetch(url.replace('years', `songs/A/year`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ year: 1999 }),
      }),
    );
    expect(await runCheck()).toMatchObject({ stopped: null, left: 0 });
    expect(ai.asked).toEqual([keyOf('B')]);
    expect(read()).toBe(song('A', 1999, 'confirmed,,') + song('B', 2004, 'to-confirm,,unknown'));
  });

  it('asks nothing when the host presses stop while MusicBrainz answers; the next run asks', async () => {
    save(song('A', 2004) + song('B', 2004));
    await start({ musicBrainzYears: { A: 1973 } });
    duringLookUp(() => post('stop'));
    expect(await runCheck()).toMatchObject({ stopped: null, left: 2 });
    expect(ai.asked).toEqual([]);
    expect(read()).toBe(song('A', 2004, 'to-confirm,1973,') + song('B', 2004));
    expect(await runCheck()).toMatchObject({ stopped: null, left: 0 });
    expect(ai.asked).toEqual([keyOf('A'), keyOf('B')]);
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
    expect(ai.asked).toEqual([keyOf('B')]);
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
      save(song('A', 2004) + song('B', 2004));
      await start({ musicBrainzYears: { A: 1973 }, aiYears: { A: 1973 } });
      duringLookUp(stopAndCheck());
      expect(await runCheck()).toMatchObject({ stopped: null, left: 0, run: { done: 2, left: 0 } });
      expect(musicBrainz.asked).toEqual([keyOf('A'), keyOf('B')]);
      expect(ai.asked).toEqual([keyOf('A'), keyOf('B')]);
      expect(read()).toBe(song('A', 1973, 'auto-confirmed,,1973') + song('B', 2004, 'to-confirm,,unknown'));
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
      await start({ musicBrainzYears: { A: 1973 }, aiYears: { A: 1973 } });
      duringLookUp(stopAndCheck({ spotifyIds: ['A'] }));
      expect(await runCheck()).toMatchObject({ stopped: null, left: 1, run: { done: 1, left: 0 } });
      expect(musicBrainz.asked).toEqual([keyOf('A'), keyOf('A')]);
      expect(ai.asked).toEqual([keyOf('A')]);
      expect(read()).toBe(song('A', 1973, 'auto-confirmed,,1973') + song('B', 2004));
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
      expect(read()).toBe(song('A', 2004, 'to-confirm,,') + song('B', 1970, 'confirmed,,'));
      expect(ai.asked).toEqual([]);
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

    it('asks nothing about that song when the host confirms its year', async () => {
      save(song('A', 2004) + song('B', 2004));
      await start({ musicBrainzYears: { A: 1973 }, aiYears: { A: 1973 } });
      duringLookUp(async () => {
        await stopAndCheck()();
        await fetch(url.replace('years', 'songs/A/year'), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ year: 1999 }),
        });
      });
      expect(await runCheck()).toMatchObject({ stopped: null, left: 0, run: { done: 1, left: 0 } });
      expect(musicBrainz.asked).toEqual([keyOf('A'), keyOf('B')]);
      expect(ai.asked).toEqual([keyOf('B')]);
      expect(read()).toBe(song('A', 1999, 'confirmed,,') + song('B', 2004, 'to-confirm,,unknown'));
    });

    it('is gone after a second stop', async () => {
      save(song('A', 2004) + song('B', 2004));
      await start({});
      duringLookUp(
        once(async () => {
          await stopAndCheck()();
          expect(await job()).toMatchObject({
            current: { spotifyId: 'A' },
            queued: ['A', 'B'],
            run: { done: 0, left: 2 },
          });
          await post('stop');
        }),
      );
      expect(await runCheck()).toMatchObject({ stopped: null, left: 2, queued: [] });
      expect(ai.asked).toEqual([]);
      expect(read()).toBe(song('A', 2004, 'to-confirm,,') + song('B', 2004));
    });
  });

  const unsureSongs = async (): Promise<SongRow[]> =>
    ((await (await fetch(url.replace('years', 'songs?collection=all&tab=unsure'))).json()) as SongsPage).items;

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
      ['B', undefined, 'unknown'],
      ['C', 1985, undefined],
    ]);
  });

  it.each([
    ['with a key: also the ones that AI did not see', true, 2, [keyOf('A'), keyOf('C')], 1],
    ['without a key: only the ones without a status', false, 1, [], 0],
  ])('checks the songs of one Collection %s', async (_, hasKey, toCheck, askedAi, leftInAll) => {
    save(song('A', 1990, 'to-confirm,1973,') + song('B', 1990, 'to-confirm,1973,unknown') + song('C', 1990));
    save(song('D', 1990, 'to-confirm,1973,'), 'b.csv');
    await start({}, { hasKey });
    const page = (await (await fetch(url.replace('years', 'songs?collection=a'))).json()) as SongsPage;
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
    const chosen = await fetch(url.replace('years', 'songs/A/year'), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ year: 1980 }),
    });
    expect(chosen.status).toBe(204);

    await stop();
    store = new KvStore(':memory:');
    await start({ musicBrainzYears: { A: 1973 }, aiYears: { A: 1980 } });
    const all = (await (await fetch(url.replace('years', 'songs?collection=all'))).json()) as SongsPage;
    expect(all).toMatchObject({
      unsure: 0,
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
      options?.onRetry?.();
      seen.push((await job()).isRetrying);

      return [];
    };

    expect(await runCheck()).toMatchObject({ isRetrying: false });
    expect(seen).toEqual([true]);
  });

  it('says which provider it asks', async () => {
    save(song('A', 2004));
    await start({ musicBrainzYears: { A: 1973 }, aiYears: { A: 1973 } });
    const seen: (string | null)[] = [];
    const { searchRecordings } = musicBrainz;
    const { findYear } = ai;

    musicBrainz.searchRecordings = async (...args) => {
      seen.push((await job()).provider);

      return searchRecordings(...args);
    };

    ai.findYear = async (asked) => {
      seen.push((await job()).provider);

      return findYear(asked);
    };

    expect(await runCheck()).toMatchObject({ provider: null });
    expect(seen).toEqual(['musicBrainz', 'ai']);
  });

  it.each([
    ['musicBrainz', ',,'],
    ['ai', 'to-confirm,1973,'],
  ])('names the first provider in the answer to the start: %s', async (provider, cells) => {
    save(song('A', 2004, cells));
    await start({});
    expect(((await (await post('check')).json()) as YearsStatus).job).toMatchObject({ running: true, provider });
    await untilIdle();
  });

  it.each([
    ['on', { hasKey: true, hostKey: 'secret' }],
    ['no-api-key', { hasKey: false, hostKey: 'secret' }],
    ['no-host-key', { hasKey: false }],
  ])('says if AI is on: %s', async (state, options) => {
    await start({}, options);
    const res = await fetch(url, { headers: { Cookie: 'mp_host_key=secret' } });
    expect(await res.json()).toMatchObject({ ai: state });
  });
});
