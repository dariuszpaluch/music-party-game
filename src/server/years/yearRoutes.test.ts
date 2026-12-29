import { appendFileSync, chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import fsPromises from 'fs/promises';
import { tmpdir } from 'os';
import path from 'path';

import type { SongsPage } from '../../shared/songs';
import type { YearCheckStatus, YearsStatus } from '../../shared/years';
import { KvStore } from '../core';
import { createSongEdits } from '../songs/songEdits';
import { createFakeMusicBrainz } from '../testing/fakeMusicBrainz';
import { startTestParty, type TestParty } from '../testing/testParty';
import { createMusicBrainz, type MbRecording } from './musicBrainz';

const HOST = { 'Content-Type': 'application/json' };
const HEAD = 'artist,title,year,spotify\n';
const link = (id: string): string => `https://open.spotify.com/track/${id}`;
const FILES = {
  'fx-oldies.csv': `${HEAD}Both,Shared Song,1970,${link('SHARED')}\n`,
  'fx-mixed.csv': `${HEAD}Jim Croce,Bad Bad Leroy Brown - 2004 Remaster,2004,${link('CLEAR')}
Nobody,Unknown Song,2010,${link('UNKNOWN')}
Newer,Newer Song,1990,${link('NEWER')}
Both,Shared Song,1999,${link('SHARED')}\n`,
};
const hit = (title: string, artist: string, year: number): MbRecording => ({ title, artist, score: 100, year });
const ANSWERS = {
  'Bad Bad Leroy Brown - 2004 Remaster|Jim Croce': [
    hit('Bad, Bad Leroy Brown', 'Jim Croce', 1973),
    hit('Bad, Bad Leroy Brown', 'Jim Croce', 1973),
  ],
  'Newer Song|Newer': [hit('Newer Song', 'Newer', 1995)],
  'Shared Song|Both': [hit('Shared Song', 'Both', 1970)],
};
const IDLE_PROVIDERS: YearCheckStatus['providers'] = {
  musicBrainz: { state: 'idle', current: null },
  ai: { state: 'idle', current: null },
};
/** In the order of the Song list: by year. */
const ALL_ASKED = [
  'Shared Song|Both',
  'Newer Song|Newer',
  'Bad Bad Leroy Brown - 2004 Remaster|Jim Croce',
  'Unknown Song|Nobody',
];

describe('year routes (fake MusicBrainz)', () => {
  let party: TestParty;
  let dir: string;
  let store: KvStore;
  let musicBrainz: ReturnType<typeof createFakeMusicBrainz>;

  const start = async (musicDir?: string): Promise<void> => {
    musicBrainz = createFakeMusicBrainz(ANSWERS);
    party = await startTestParty({ store, collectionsDir: dir, musicDir, musicBrainz });
  };

  const call = (method: string, route: string, body?: unknown, headers: Record<string, string> = HOST) =>
    fetch(`${party.url}/api/host/${route}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const years = async (): Promise<YearsStatus> => (await call('GET', 'years')).json() as Promise<YearsStatus>;

  const untilIdle = async (): Promise<YearsStatus> => {
    for (let i = 0; i < 100; i += 1) {
      const status = await years();

      if (!status.job.running) {
        return status;
      }

      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    throw new Error('check did not end');
  };

  const runCheck = async (songIds?: string[]): Promise<YearsStatus> => {
    await call('POST', 'years/check', songIds && { songIds });

    return untilIdle();
  };

  const songs = async (query = '?collection=all'): Promise<SongsPage> =>
    (await (await call('GET', `songs${query}`)).json()) as SongsPage;
  const row = async (songId: string) => (await songs('?collection=all')).items.find((item) => item.songId === songId)!;

  const fix = async (songId: string, year: number): Promise<Response> => {
    const { title, artist } = await row(songId);

    return call('PUT', `songs/${songId}`, { title, artist, year });
  };

  beforeEach(async () => {
    dir = mkdtempSync(path.join(tmpdir(), 'years-'));
    Object.entries(FILES).forEach(([name, text]) => writeFileSync(path.join(dir, name), text));
    store = new KvStore(':memory:');
    await start();
  });
  afterEach(async () => {
    await party.stop();
    store.close();
    chmodSync(dir, 0o755);
    rmSync(dir, { recursive: true });
  });

  it('starts no check by itself: not at the start, not when the TV reads the status or the song list', async () => {
    await years();
    await songs();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(musicBrainz.asked).toEqual([]);
    expect((await years()).job).toMatchObject({ running: false, done: 0, queued: [] });
    await party.stop();
    await start();
    await years();
    expect(musicBrainz.asked).toEqual([]);
  });

  it('checks the songs of every Collection once, with the one year of the song, and counts the unsure ones', async () => {
    const before = await years();
    expect(before.job).toEqual({
      running: false,
      done: 0,
      total: 4,
      left: 4,
      unsure: 0,
      stopped: null,
      reachedAiLimit: null,
      providers: IDLE_PROVIDERS,
      queued: [],
      run: { done: 0, left: 0 },
    });
    const after = await runCheck();
    expect(after.job).toEqual({ ...before.job, done: 4, left: 0, unsure: 3, run: { done: 4, left: 0 } });
    const rows = (await songs()).items;
    expect(rows.filter(({ unsure }) => unsure).map(({ songId }) => songId)).toEqual(['CLEAR', 'NEWER', 'UNKNOWN']);
    expect(rows.find(({ songId }) => songId === 'CLEAR')).toMatchObject({
      year: 1973,
      collectionYear: 2004,
      source: 'csv',
      proposedMusicBrainz: 1973,
      isChecked: true,
    });
    expect(rows.find(({ songId }) => songId === 'SHARED')).toMatchObject({
      year: 1970,
      source: 'auto-confirmed',
      unsure: false,
      isChecked: true,
    });
    expect(musicBrainz.asked.filter((asked) => asked === 'Shared Song|Both')).toHaveLength(1);
  });

  it('leaves out a song the collection file has no title, artist or year for: the game looks it up', async () => {
    appendFileSync(path.join(dir, 'fx-mixed.csv'), `,,,${link('LINKONLY')}\nSome,Song,,${link('NOYEAR')}\n`);
    expect((await years()).job.total).toBe(4);
    expect((await runCheck()).job.done).toBe(4);
    expect((await call('POST', 'years/check', { songIds: ['LINKONLY'] })).status).toBe(200);
    expect(musicBrainz.asked).toEqual(ALL_ASKED);
  });

  it('checks only the listed songs, and again one that has a result', async () => {
    await runCheck(['NEWER']);
    expect(musicBrainz.asked).toEqual(['Newer Song|Newer']);
    expect((await years()).job).toMatchObject({ done: 1, unsure: 1 });

    musicBrainz.searchRecordings = async (title, artist) => {
      musicBrainz.asked.push(`${title}|${artist}`);

      return [hit('Newer Song', 'Newer', 1990)];
    };

    const again = await runCheck(['NEWER']);
    expect(musicBrainz.asked).toEqual(['Newer Song|Newer', 'Newer Song|Newer']);
    expect(again.job).toMatchObject({ done: 1, unsure: 0 });
    expect((await songs()).items.find(({ songId }) => songId === 'NEWER')).toMatchObject({
      source: 'auto-confirmed',
      unsure: false,
    });
    await runCheck();
    expect(musicBrainz.asked.filter((asked) => asked.startsWith('Newer Song'))).toHaveLength(2);
  });

  it('looks up a song once when the list names it twice', async () => {
    expect((await runCheck(['NEWER', 'NEWER'])).job.run).toEqual({ done: 1, left: 0 });
    expect(musicBrainz.asked).toEqual(['Newer Song|Newer']);
  });

  it('never looks up a song with a Confirmed year, even when it is listed', async () => {
    await fix('UNKNOWN', 2008);
    await runCheck(['UNKNOWN']);
    expect(musicBrainz.asked).toEqual([]);
    expect(await (await call('POST', 'years/check', { songIds: ['NOPE'] })).status).toBe(200);
    expect(musicBrainz.asked).toEqual([]);
    expect((await call('POST', 'years/check', { songIds: 'x' })).status).toBe(400);
  });

  it('shows the song in progress and the queue, and stop drops the queue but saves the song in progress', async () => {
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    musicBrainz.searchRecordings = async (title, artist) => {
      musicBrainz.asked.push(`${title}|${artist}`);
      await gate;

      return [];
    };

    const started = (await (await call('POST', 'years/check')).json()) as YearsStatus;
    expect(started.job.running).toBe(true);

    for (let i = 0; i < 100 && !(await years()).job.providers.musicBrainz.current; i += 1) {
      await new Promise((r) => setTimeout(r, 5));
    }

    const running = (await years()).job;
    expect(running.providers.musicBrainz.current).toEqual({
      songId: 'SHARED',
      title: 'Shared Song',
      artist: 'Both',
    });
    expect(running.queued).toEqual(['NEWER', 'CLEAR', 'UNKNOWN']);
    expect(
      ((await (await call('POST', 'years/check', { songIds: ['SHARED', 'UNKNOWN'] })).json()) as YearsStatus).job
        .queued,
    ).toEqual(['UNKNOWN', 'NEWER', 'CLEAR']);

    const stopped = (await (await call('POST', 'years/stop')).json()) as YearsStatus;
    expect(stopped.job.queued).toEqual([]);
    release();
    const idle = await untilIdle();
    expect(musicBrainz.asked).toEqual(['Shared Song|Both']);
    expect(idle.job).toMatchObject({ done: 1, running: false, stopped: null, providers: IDLE_PROVIDERS });
  });

  it('saves the result in a row that has only a Song file, and copies it to a repeat of the row', async () => {
    const file = path.join(dir, 'files.csv');
    writeFileSync(
      file,
      'artist,title,year,file\nNewer,Newer Song,1995,rock/newer.mp3\nNewer,Newer Song,1999,rock\\newer.mp3\n',
    );
    await party.stop();
    await start(path.join(dir, 'music'));
    await call('POST', 'years/check', { collection: 'files' });
    await untilIdle();
    expect(readFileSync(file, 'utf8')).toBe(
      'artist,title,year,file,status\nNewer,Newer Song,1995,rock/newer.mp3,auto-confirmed\nNewer,Newer Song,1995,rock\\newer.mp3,auto-confirmed\n',
    );
  });

  it('keeps every result and warning after a server restart, and checks nothing again by itself', async () => {
    await runCheck();
    await fix('UNKNOWN', 2008);
    expect(await runCheck()).toMatchObject({ job: { done: 4, total: 4 } });
    expect(musicBrainz.asked).toEqual(ALL_ASKED);
    await party.stop();
    await start();
    expect((await years()).job).toMatchObject({ done: 4, total: 4, left: 0, unsure: 2 });
    const unsure = (await songs('?collection=all&tab=unsure')).items;
    expect(unsure.map(({ songId, proposedMusicBrainz }) => [songId, proposedMusicBrainz])).toEqual([
      ['CLEAR', 1973],
      ['NEWER', 1995],
    ]);
    await runCheck();
    expect(musicBrainz.asked).toEqual([]);
  });

  it('continues with the missing songs after a stop and keeps what was saved', async () => {
    const answer = async (title: string, artist: string) => {
      musicBrainz.asked.push(`${title}|${artist}`);

      return ANSWERS[`${title}|${artist}` as keyof typeof ANSWERS] ?? [];
    };

    musicBrainz.searchRecordings = async (title, artist) => {
      if (title === 'Newer Song') {
        throw new Error('network down');
      }

      return answer(title, artist);
    };

    const stopped = await runCheck();
    expect(stopped.job).toMatchObject({ done: 1, total: 4, stopped: 'look-up-failed' });
    musicBrainz.asked.length = 0;
    musicBrainz.searchRecordings = answer;
    const finished = await runCheck();
    expect(musicBrainz.asked).toEqual(ALL_ASKED.slice(1));
    expect(finished.job).toMatchObject({ done: 4, stopped: null });
  });

  it('keeps a host choice made while the request for that song runs', async () => {
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    musicBrainz.searchRecordings = async () => {
      await gate;

      return [hit('Bad, Bad Leroy Brown', 'Jim Croce', 1973)];
    };

    await call('POST', 'years/check', { songIds: ['CLEAR'] });

    for (let i = 0; i < 100 && !(await years()).job.providers.musicBrainz.current; i += 1) {
      await new Promise((r) => setTimeout(r, 5));
    }

    await fix('CLEAR', 1999);
    release();
    await untilIdle();
    expect((await songs()).items.find(({ songId }) => songId === 'CLEAR')).toMatchObject({
      year: 1999,
      source: 'confirmed',
    });
  });

  it('an error stops the check and drops the queue, and the next check starts again from the missing songs', async () => {
    musicBrainz.searchRecordings = async () => {
      throw new Error('network down');
    };

    const stopped = await runCheck();
    expect(stopped.job).toMatchObject({
      done: 0,
      stopped: 'look-up-failed',
      running: false,
      queued: [],
      providers: IDLE_PROVIDERS,
    });
    musicBrainz.searchRecordings = async (title, artist) => ANSWERS[`${title}|${artist}` as keyof typeof ANSWERS] ?? [];
    const again = await runCheck();
    expect(again.job).toMatchObject({ done: 4, stopped: null, queued: [] });
  });

  it('waits for a MusicBrainz that does not answer, goes on by itself, and a stop ends the wait at once', async () => {
    const until = async (isTrue: () => Promise<boolean>): Promise<void> => {
      for (let i = 0; i < 100 && !(await isTrue()); i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
    };

    const endWaits: (() => void)[] = [];
    let isDown = true;
    let requests = 0;
    const client = createMusicBrainz({
      contact: undefined,
      now: () => requests * 2_000,
      fetch: async () => {
        requests += 1;

        if (isDown) {
          throw new TypeError('fetch failed');
        }

        return new Response(JSON.stringify({ recordings: [] }));
      },
      sleep: (_ms, signal) =>
        new Promise((resolve, reject) => {
          endWaits.push(resolve);
          signal?.addEventListener('abort', () => reject(new DOMException('stopped', 'AbortError')));
        }),
    });
    musicBrainz.searchRecordings = client.searchRecordings;

    await call('POST', 'years/check');
    await until(async () => (await years()).job.providers.musicBrainz.state === 'retrying');
    expect((await years()).job).toMatchObject({ running: true, stopped: null, done: 0 });
    isDown = false;
    endWaits.forEach((endWait) => endWait());
    expect((await untilIdle()).job).toMatchObject({ done: 4, stopped: null });

    isDown = true;
    await call('POST', 'years/check', { songIds: ['CLEAR', 'NEWER'] });
    await until(async () => (await years()).job.providers.musicBrainz.state === 'retrying');
    const asked = requests;
    await call('POST', 'years/stop');
    expect((await untilIdle()).job).toMatchObject({ done: 4, stopped: null, providers: IDLE_PROVIDERS, queued: [] });
    expect(requests).toBe(asked);
  });

  it('reads the CSV files once for the polls of the TV, and again at a check', async () => {
    await years();
    appendFileSync(path.join(dir, 'fx-mixed.csv'), `New,New Song,2001,${link('NEW')}\n`);
    expect((await years()).job.total).toBe(4);
    expect((await runCheck()).job.total).toBe(5);
  });

  it('a confirmed year leaves the unsure tab; a bad year or song is refused', async () => {
    await runCheck();
    expect((await songs('?collection=all&tab=unsure')).total).toBe(3);
    await fix('NEWER', 2008);
    const left = await songs('?collection=all&tab=unsure');
    expect(left.items.map(({ songId }) => songId)).toEqual(['CLEAR', 'UNKNOWN']);
    expect(left.tabCounts.unsure).toBe(2);
    expect((await years()).job.unsure).toBe(2);
    expect((await fix('UNKNOWN', 12)).status).toBe(400);
    expect((await call('PUT', 'songs/UNKNOWN', { title: 'a', artist: 'b', year: 'x' })).status).toBe(400);
    expect((await call('PUT', 'songs/NOPE', { title: 'a', artist: 'b', year: 2000 })).status).toBe(404);
  });

  it('looks up the edited title and artist of a song with no Confirmed year', async () => {
    await party.stop();
    await createSongEdits({ store }).set('UNKNOWN', { title: 'Unknown Edited', artist: 'Somebody' });
    await start();
    await runCheck(['UNKNOWN']);
    expect(musicBrainz.asked).toEqual(['Unknown Edited|Somebody']);
  });

  it('a host save takes the song out of the queue, and a look-up that was running does not overwrite it', async () => {
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    musicBrainz.searchRecordings = async (title, artist) => {
      musicBrainz.asked.push(`${title}|${artist}`);
      await gate;

      return [];
    };

    await call('POST', 'years/check', { songIds: ['CLEAR', 'UNKNOWN', 'NEWER', 'SHARED'] });

    for (let i = 0; i < 100 && !(await years()).job.providers.musicBrainz.current; i += 1) {
      await new Promise((r) => setTimeout(r, 5));
    }

    expect((await years()).job.queued).toEqual(['UNKNOWN', 'NEWER', 'SHARED']);
    await call('PUT', 'songs/UNKNOWN', { title: 'Unknown Song', artist: 'Nobody', year: 2011 });
    await call('PUT', 'songs/CLEAR', { title: 'Bad Bad Leroy Brown - 2004 Remaster', artist: 'Jim Croce', year: 2005 });
    expect((await years()).job.queued).toEqual(['NEWER', 'SHARED']);
    release();
    await untilIdle();
    expect(musicBrainz.asked).toEqual([
      'Bad Bad Leroy Brown - 2004 Remaster|Jim Croce',
      'Newer Song|Newer',
      'Shared Song|Both',
    ]);
    expect(await row('CLEAR')).toMatchObject({ year: 2005, source: 'confirmed' });
    expect(await row('UNKNOWN')).toMatchObject({ year: 2011, source: 'confirmed' });
  });

  it('a queued second check of a song whose MusicBrainz year the host chooses meanwhile is dropped', async () => {
    await runCheck(['NEWER']);
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    musicBrainz.searchRecordings = async (title, artist) => {
      musicBrainz.asked.push(`${title}|${artist}`);
      await gate;

      return [];
    };

    musicBrainz.asked.length = 0;
    await call('POST', 'years/check', { songIds: ['CLEAR', 'NEWER'] });

    for (let i = 0; i < 100 && !(await years()).job.providers.musicBrainz.current; i += 1) {
      await new Promise((r) => setTimeout(r, 5));
    }

    expect((await years()).job.queued).toEqual(['NEWER']);
    await call('PUT', 'songs/NEWER', { title: 'Newer Song', artist: 'Newer', year: 1995 });
    release();
    await untilIdle();
    expect(musicBrainz.asked).toEqual(['Bad Bad Leroy Brown - 2004 Remaster|Jim Croce']);
    expect(await row('NEWER')).toMatchObject({ year: 1995, source: 'confirmed', unsure: false });
  });

  describe('the check of a Collection filter', () => {
    const WITH_STATUS = 'artist,title,year,spotify,status\n';
    const line = (id: string, status = '', year = 1990): string => `Band,${id},${year},${link(id)},${status}\n`;
    const read = (name: string): string => readFileSync(path.join(dir, name), 'utf8');

    const useOnly = (files: Record<string, string>): void => {
      Object.keys(FILES).forEach((name) => rmSync(path.join(dir, name)));
      Object.entries(files).forEach(([name, rows]) => writeFileSync(path.join(dir, name), WITH_STATUS + rows));
    };

    const chooseCollections = (...picked: string[]): Promise<Response> => call('POST', 'collections', { picked });
    const toCheck = async (collection: string, query = ''): Promise<number> =>
      (await songs(`?collection=${collection}${query}`)).toCheck;

    const checkFilter = async (collection: string): Promise<YearsStatus> => {
      expect((await call('POST', 'years/check', { collection })).status).toBe(200);

      return untilIdle();
    };

    const holdLookUps = (): (() => void) => {
      let release = (): void => undefined;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });

      musicBrainz.searchRecordings = async (title, artist) => {
        musicBrainz.asked.push(`${title}|${artist}`);
        await gate;

        return [];
      };

      return () => release();
    };

    it.each([
      ['the picked Collections', 'picked', ['B', 'C'], 1],
      ['all Collections', 'all', ['A', 'B', 'C'], 0],
      ['one Collection', 'a', ['A'], 2],
    ])('takes only the songs without a status of %s', async (_, collection, expected, leftInAll) => {
      useOnly({
        'a.csv': line('A') + line('A2', 'to-confirm') + line('A3', 'confirmed'),
        'b.csv': line('B') + line('B2', 'auto-confirmed'),
        'c.csv': line('C') + line('B'),
      });
      await chooseCollections('b', 'c');
      expect(await toCheck(collection)).toBe(expected.length);
      expect((await checkFilter(collection)).job).toMatchObject({
        left: leftInAll,
        run: { done: expected.length, left: 0 },
      });
      expect(musicBrainz.asked).toEqual(expected.map((id) => `${id}|Band`));
      expect(await toCheck(collection)).toBe(0);
    });

    it('counts the songs of the filter whatever the search, the tab and the loaded rows', async () => {
      useOnly({ 'a.csv': line('A') + line('B') + line('C') });
      expect(await toCheck('a', '&q=nothing&tab=off&limit=1')).toBe(3);
    });

    it('starts no run when the filter has nothing to check, also when another Collection has', async () => {
      const files = {
        'a.csv': line('A', 'confirmed'),
        'b.csv': line('B') + line('C'),
        'c.csv': line('C', 'confirmed'),
      };
      useOnly(files);
      expect(await toCheck('a')).toBe(0);
      expect(await toCheck('b')).toBe(2);
      expect((await checkFilter('a')).job).toMatchObject({ left: 2, run: { done: 0, left: 0 } });
      expect(await toCheck('unknown')).toBe(0);
      await checkFilter('unknown');
      expect(musicBrainz.asked).toEqual([]);
      expect(read('b.csv')).toBe(WITH_STATUS + files['b.csv']);
    });

    it('starts a run for a filter that has only a song with rows that differ', async () => {
      useOnly({ 'a.csv': line('A', '', 1980), 'b.csv': line('A', 'confirmed') });
      expect(await toCheck('a')).toBe(1);
      expect((await checkFilter('a')).job).toMatchObject({ left: 0, stopped: null, run: { done: 1, left: 0 } });
      expect(musicBrainz.asked).toEqual([]);
      expect(read('a.csv')).toBe(WITH_STATUS + line('A', 'confirmed'));
      expect(await toCheck('a')).toBe(0);
    });

    it('counts the songs of the run, and adds the songs of a second filter to it', async () => {
      useOnly({ 'a.csv': line('A') + line('B'), 'b.csv': line('B') + line('C'), 'c.csv': line('D') });
      const release = holdLookUps();
      await call('POST', 'years/check', { collection: 'a' });
      expect((await years()).job).toMatchObject({ left: 4, run: { done: 0, left: 2 } });
      expect(await toCheck('a')).toBe(0);
      expect(await toCheck('b')).toBe(1);

      await call('POST', 'years/check', { collection: 'b' });
      expect((await years()).job).toMatchObject({ queued: ['B', 'C'], run: { done: 0, left: 3 } });
      await call('PUT', 'songs/B/year', { year: 1990 });
      expect((await years()).job).toMatchObject({ queued: ['C'], run: { done: 0, left: 2 } });
      release();
      expect((await untilIdle()).job).toMatchObject({ left: 1, run: { done: 2, left: 0 } });
      expect((await checkFilter('c')).job).toMatchObject({ left: 0, run: { done: 1, left: 0 } });
    });

    it('counts the songs with rows that differ in the run, once each', async () => {
      useOnly({
        'a.csv': line('A', '', 1980) + line('B', '', 1980) + line('C'),
        'b.csv': line('A', 'confirmed') + line('B'),
        'c.csv': line('D', '', 1980) + line('D', 'confirmed'),
      });
      const release = holdLookUps();
      expect(await toCheck('a')).toBe(3);
      const started = (await (await call('POST', 'years/check', { collection: 'a' })).json()) as YearsStatus;
      expect(started.job.run.done + started.job.run.left).toBe(3);
      release();
      expect((await untilIdle()).job.run).toEqual({ done: 3, left: 0 });
    });

    it('starts the counts again when the host starts a check after a stop, also while the last song is in progress', async () => {
      useOnly({ 'a.csv': line('A') + line('B') + line('C'), 'b.csv': line('D') + line('E') });
      const releaseFirst = holdLookUps();
      await call('POST', 'years/check', { collection: 'a' });

      for (let i = 0; i < 100 && !musicBrainz.asked.length; i += 1) {
        await new Promise((r) => setTimeout(r, 5));
      }

      const releaseSecond = holdLookUps();
      releaseFirst();

      for (let i = 0; i < 100 && musicBrainz.asked.length < 2; i += 1) {
        await new Promise((r) => setTimeout(r, 5));
      }

      expect((await years()).job.run).toEqual({ done: 1, left: 2 });
      await call('POST', 'years/stop');
      await call('POST', 'years/check', { collection: 'b' });
      expect((await years()).job).toMatchObject({
        providers: { musicBrainz: { current: { songId: 'B' } } },
        run: { done: 0, left: 2 },
      });
      releaseSecond();
      expect((await untilIdle()).job).toMatchObject({ left: 1, run: { done: 2, left: 0 } });
    });

    it('gives the songs back to the filter after a stop', async () => {
      useOnly({ 'a.csv': line('A') + line('B') });
      const release = holdLookUps();
      await call('POST', 'years/check', { collection: 'a' });
      expect(await toCheck('a')).toBe(0);
      await call('POST', 'years/stop');
      expect((await years()).job.run).toEqual({ done: 0, left: 1 });
      release();
      await untilIdle();
      expect(await toCheck('a')).toBe(1);
    });

    it('refuses a request with both a filter and chosen songs, and a filter that is not a text', async () => {
      expect((await call('POST', 'years/check', { collection: 'all', songIds: ['CLEAR'] })).status).toBe(400);
      expect((await call('POST', 'years/check', { collection: 1 })).status).toBe(400);
      expect(musicBrainz.asked).toEqual([]);
    });
  });

  describe('the host decides an Unsure year', () => {
    const save = (songId: string, body: object) => call('PUT', `songs/${songId}`, body);
    const csv = (): string => readFileSync(path.join(dir, 'fx-mixed.csv'), 'utf8');

    it('uses the Proposed year in the game, and keeps the year of the file', async () => {
      await runCheck();
      expect(csv()).toContain(`Newer,Newer Song,1990,${link('NEWER')},to-confirm,1995`);
      expect(await row('NEWER')).toMatchObject({
        year: 1995,
        collectionYear: 1990,
        proposedMusicBrainz: 1995,
        unsure: true,
        isChecked: true,
      });
    });

    it('warns about a song that MusicBrainz does not know, and "Zostaw" confirms its year', async () => {
      await runCheck();
      const unknown = await row('UNKNOWN');
      expect(unknown).toMatchObject({ year: 2010, unsure: true, isChecked: true });
      expect(unknown).not.toHaveProperty('proposedMusicBrainz');
      expect((await call('PUT', 'songs/UNKNOWN/year', { year: 2010 })).status).toBe(204);
      expect(await row('UNKNOWN')).toMatchObject({ year: 2010, source: 'confirmed', unsure: false });
    });

    it('"Zostaw" writes `confirmed`: the warning goes and the song is never checked again', async () => {
      await runCheck();
      expect((await call('PUT', 'songs/NEWER/year', { year: 1990 })).status).toBe(204);
      expect(csv()).toContain(`Newer,Newer Song,1990,${link('NEWER')},confirmed,1995`);
      expect(await row('NEWER')).toMatchObject({ year: 1990, source: 'confirmed', unsure: false, isChecked: false });
      expect((await years()).job).toMatchObject({ done: 4, total: 4, unsure: 2 });
      musicBrainz.asked.length = 0;
      await runCheck(['NEWER']);
      expect(musicBrainz.asked).toEqual([]);
    });

    it('a typed year writes the year and `confirmed`', async () => {
      await runCheck();
      expect((await save('NEWER', { title: 'Newer Song', artist: 'Newer', year: 1995 })).status).toBe(204);
      expect(csv()).toContain(`Newer,Newer Song,1995,${link('NEWER')},confirmed,1995`);
      expect(await row('NEWER')).toMatchObject({ year: 1995, source: 'confirmed', unsure: false });
    });

    it('`confirmed` in one file is enough: the song has that year, and no check looks it up', async () => {
      writeFileSync(
        path.join(dir, 'fx-oldies.csv'),
        `artist,title,year,spotify,status\nBoth,Shared Song,2005,${link('SHARED')},confirmed\n`,
      );
      await runCheck(['SHARED']);
      expect(musicBrainz.asked).toEqual([]);
      expect(await row('SHARED')).toMatchObject({ year: 2005, source: 'confirmed' });
    });

    it('a save with the same year confirms the year of a song that was never checked', async () => {
      await save('CLEAR', { title: 'Clear Edited', artist: 'Jim Croce', year: 2004 });
      expect(await row('CLEAR')).toMatchObject({
        title: 'Clear Edited',
        year: 2004,
        source: 'confirmed',
        unsure: false,
      });
      await runCheck(['CLEAR']);
      expect(musicBrainz.asked).toEqual([]);
    });

    it('refuses bad input and unknown songs', async () => {
      expect((await save('CLEAR', { title: ' ', artist: 'x', year: 2004 })).status).toBe(400);
      expect((await save('CLEAR', { title: 'x', artist: '', year: 2004 })).status).toBe(400);
      expect((await save('CLEAR', { title: 'x', artist: 'y', year: 1899 })).status).toBe(400);
      expect((await save('CLEAR', { title: 'x', artist: 'y', year: 2101 })).status).toBe(400);
      expect((await save('CLEAR', { title: 'x', artist: 'y', year: 2000.5 })).status).toBe(400);
      expect((await save('NOPE', { title: 'x', artist: 'y', year: 2000 })).status).toBe(404);
    });
  });

  describe('the Year check saves its result in the files', () => {
    const WITH_STATUS = 'artist,title,year,spotify,status\n';
    const save = (name: string, rows: string): void => writeFileSync(path.join(dir, name), WITH_STATUS + rows);
    const read = (name: string): string => readFileSync(path.join(dir, name), 'utf8');
    const shared = (year: number, status = ''): string => `Both,Shared Song,${year},${link('SHARED')},${status}\n`;

    const useOnly = (files: Record<string, string>): void => {
      Object.keys(FILES).forEach((name) => rmSync(path.join(dir, name)));
      Object.entries(files).forEach(([name, rows]) => save(name, rows));
    };

    const startServerAgain = async (): Promise<void> => {
      await party.stop();
      await start();
    };

    beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => undefined));
    afterEach(() => jest.restoreAllMocks());

    it('writes `auto-confirmed` to every row of a song in two files, and asks once', async () => {
      useOnly({ 'a.csv': shared(1970), 'b.csv': shared(1970) });
      await runCheck();
      expect(musicBrainz.asked).toEqual(['Shared Song|Both']);
      expect([read('a.csv'), read('b.csv')]).toEqual(Array(2).fill(WITH_STATUS + shared(1970, 'auto-confirmed')));
    });

    it('is still auto-confirmed after a restart, and is not checked again by itself', async () => {
      useOnly({ 'a.csv': shared(1970) });
      await runCheck();
      await startServerAgain();
      expect((await years()).job).toMatchObject({ done: 1, total: 1, left: 0 });
      expect(await row('SHARED')).toMatchObject({ source: 'auto-confirmed', isChecked: true, unsure: false });
      await runCheck();
      expect(musicBrainz.asked).toEqual([]);
    });

    it.each([['auto-confirmed'], ['to-confirm']])(
      'checks a chosen `%s` song again, but not by itself',
      async (status) => {
        useOnly({ 'a.csv': shared(1970, status) });
        await runCheck();
        expect(musicBrainz.asked).toEqual([]);
        await runCheck(['SHARED']);
        expect(musicBrainz.asked).toEqual(['Shared Song|Both']);
        expect(read('a.csv')).toBe(WITH_STATUS + shared(1970, 'auto-confirmed'));
      },
    );

    describe('what MusicBrainz says about a song of 1990', () => {
      const WITH_PROPOSAL = 'artist,title,year,spotify,status,proposed_musicbrainz\n';
      const newer = (cells: string): string => `Newer,Newer Song,1990,${link('NEWER')}${cells}\n`;

      const answer = (...found: number[]): void => {
        musicBrainz.searchRecordings = async () => found.map((year) => hit('Newer Song', 'Newer', year));
      };

      it.each([
        ['a clear year, the same', [1990, 1990], 'auto-confirmed', ''],
        ['a clear year, another one', [1985, 1985], 'to-confirm', '1985'],
        ['a doubt: a later year', [1995], 'to-confirm', '1995'],
        ['a doubt: hits that disagree', [1970, 1985], 'to-confirm', '1970'],
        ['a doubt: one far hit', [1970], 'to-confirm', '1970'],
        ['a doubt: no clear earliest', [1988, 1982], 'to-confirm', '1982'],
        ['no match', [], 'to-confirm', ''],
      ])('%s', async (_, found, yearStatus, proposedYear) => {
        useOnly({});
        writeFileSync(path.join(dir, 'a.csv'), WITH_PROPOSAL + newer(',,'));
        answer(...found);
        await runCheck();
        expect(read('a.csv')).toBe(WITH_PROPOSAL + newer(`,${yearStatus},${proposedYear}`));
      });

      it.each([
        ['another year', [1970], 'to-confirm,1970'],
        ['no match', [], 'to-confirm,'],
        ['the same year', [1990], 'auto-confirmed,'],
      ])('a new check of the chosen song replaces the status and the Proposed year: %s', async (_, found, cells) => {
        useOnly({});
        writeFileSync(path.join(dir, 'a.csv'), WITH_PROPOSAL + newer(',to-confirm,1995'));
        answer(...found);
        await runCheck();
        expect(read('a.csv')).toBe(WITH_PROPOSAL + newer(',to-confirm,1995'));
        await runCheck(['NEWER']);
        expect(read('a.csv')).toBe(WITH_PROPOSAL + newer(`,${cells}`));
      });

      it('changes no file while MusicBrainz refuses the app (403), and asks again', async () => {
        useOnly({});
        writeFileSync(path.join(dir, 'a.csv'), WITH_PROPOSAL + newer(',to-confirm,1970'));
        const refused = async (): Promise<Response> => new Response('{}', { status: 403 });
        musicBrainz.searchRecordings = createMusicBrainz({ contact: undefined, fetch: refused }).searchRecordings;
        await call('POST', 'years/check', { songIds: ['NEWER'] });

        for (let i = 0; i < 100 && (await years()).job.providers.musicBrainz.state !== 'retrying'; i += 1) {
          await new Promise((resolve) => setTimeout(resolve, 5));
        }

        expect((await years()).job).toMatchObject({
          running: true,
          providers: { musicBrainz: { state: 'retrying' } },
          stopped: null,
        });
        await call('POST', 'years/stop');
        await untilIdle();
        expect(read('a.csv')).toBe(WITH_PROPOSAL + newer(',to-confirm,1970'));
      });

      it('adds the missing column at the end of the header, and writes every file of the song', async () => {
        useOnly({});
        const head = 'artist,title,year,spotify\n';
        ['a.csv', 'b.csv'].forEach((name) => writeFileSync(path.join(dir, name), head + newer('')));
        answer(1995);
        await runCheck();
        expect([read('a.csv'), read('b.csv')]).toEqual(Array(2).fill(WITH_PROPOSAL + newer(',to-confirm,1995')));
      });
    });

    it.each([
      ['the status', shared(1970, 'auto-confirmed'), shared(1970)],
      ['the year', shared(1970, 'auto-confirmed'), shared(1985, 'auto-confirmed')],
      ['the year, with an earlier year and no status', shared(1990, 'confirmed'), shared(1984)],
    ])('copies the strongest row to a row that differs in %s, with no look-up', async (_, strongest, other) => {
      useOnly({ 'a.csv': other, 'b.csv': strongest });
      expect((await years()).job.left).toBe(1);
      await runCheck();
      expect(musicBrainz.asked).toEqual([]);
      expect([read('a.csv'), read('b.csv')]).toEqual(Array(2).fill(WITH_STATUS + strongest));
      expect((await years()).job.left).toBe(0);
    });

    it('also copies the rows of all songs when the host asks for chosen songs', async () => {
      useOnly({ 'a.csv': shared(1990, 'confirmed'), 'b.csv': shared(1984) });
      save('c.csv', `Newer,Newer Song,1995,${link('NEWER')},\n`);
      await runCheck(['NEWER']);
      expect(read('b.csv')).toBe(WITH_STATUS + shared(1990, 'confirmed'));
      expect(read('c.csv')).toContain('auto-confirmed');
    });

    it('does not mix the end of the check with the counts of files read before its last write', async () => {
      useOnly({ 'a.csv': shared(1970) });

      const gate = () => {
        let open = (): void => undefined;
        const opened = new Promise<void>((resolve) => {
          open = resolve;
        });

        return { open: () => open(), opened };
      };

      const lookUpStarted = gate();
      const lookUp = gate();
      const oldFileRead = gate();
      const slowRead = gate();

      musicBrainz.searchRecordings = async () => {
        lookUpStarted.open();
        await lookUp.opened;

        return ANSWERS['Shared Song|Both'];
      };

      await call('POST', 'years/check');
      await lookUpStarted.opened;
      const { readFile } = fsPromises;

      const slowReadFile = async (...args: Parameters<typeof readFile>) => {
        const content = await readFile(...args);

        if (String(args[0]).endsWith('a.csv')) {
          jest.mocked(fsPromises.readFile).mockImplementation(readFile);
          oldFileRead.open();
          await slowRead.opened;
        }

        return content;
      };

      jest.spyOn(fsPromises, 'readFile').mockImplementation(slowReadFile as typeof readFile);
      const slowStatus = years();
      await oldFileRead.opened;
      lookUp.open();
      await untilIdle();
      slowRead.open();
      expect((await slowStatus).job).toMatchObject({ running: false, done: 1, left: 0 });
    });

    it('stops when the change log cannot be written, and no year changes', async () => {
      useOnly({ 'a.csv': shared(1970), 'b.csv': shared(1985) });
      mkdirSync(path.join(dir, 'year-changes.log'));
      expect((await runCheck()).job).toMatchObject({
        stopped: 'year-not-written',
        left: 1,
        queued: [],
        providers: IDLE_PROVIDERS,
      });
      expect(musicBrainz.asked).toEqual([]);
      expect(read('b.csv')).toBe(WITH_STATUS + shared(1985));
    });

    it('stops when the change log cannot be written after a look-up, and no file changes', async () => {
      useOnly({ 'a.csv': shared(1970) });

      musicBrainz.searchRecordings = async () => {
        save('b.csv', shared(1985));
        mkdirSync(path.join(dir, 'year-changes.log'));

        return ANSWERS['Shared Song|Both'];
      };

      expect((await runCheck()).job).toMatchObject({
        stopped: 'year-not-written',
        done: 0,
        left: 1,
        providers: IDLE_PROVIDERS,
      });
      expect([read('a.csv'), read('b.csv')]).toEqual([WITH_STATUS + shared(1970), WITH_STATUS + shared(1985)]);
    });

    it('never takes a song with a `confirmed` row whose year it cannot read, and logs the song once', async () => {
      const files = {
        'a.csv': shared(1970) + shared(1985),
        'b.csv': `Both,Shared Song,1985?,${link('SHARED')},confirmed\n`,
        'c.csv': `Newer,Newer Song,1990,${link('NEWER')},\n`,
      };
      useOnly(files);
      expect((await years()).job).toMatchObject({ total: 1, left: 1 });
      expect((await runCheck()).job).toMatchObject({ stopped: null, done: 1, total: 1, left: 0 });
      await runCheck(['SHARED']);
      expect(musicBrainz.asked).toEqual(['Newer Song|Newer']);
      expect([read('a.csv'), read('b.csv')]).toEqual([WITH_STATUS + files['a.csv'], WITH_STATUS + files['b.csv']]);
      expect(jest.mocked(console.error).mock.calls).toEqual([[expect.stringContaining('SHARED')]]);
    });

    it('leaves out a song with `confirmed` rows of different years, and logs the song once', async () => {
      const files = {
        'a.csv': `Both,Shared Song,1970,${link('SHARED')},confirmed\n`,
        'b.csv': `Both,Shared Song,1950,${link('SHARED')},confirmed\n`,
        'c.csv': `Newer,Newer Song,1990,${link('NEWER')},\n`,
      };
      useOnly(files);
      expect((await years()).job).toMatchObject({ done: 1, total: 2, left: 1 });
      expect((await runCheck()).job).toMatchObject({ stopped: null, done: 2, total: 2, left: 0 });
      await runCheck(['SHARED']);
      expect([read('a.csv'), read('b.csv')]).toEqual([WITH_STATUS + files['a.csv'], WITH_STATUS + files['b.csv']]);
      expect(jest.mocked(console.error).mock.calls).toEqual([[expect.stringContaining('SHARED')]]);
    });

    it('stops in a read-only folder, says so, and the song still waits for the check', async () => {
      useOnly({ 'a.csv': shared(1970) });
      chmodSync(dir, 0o555);
      expect((await runCheck()).job).toMatchObject({ stopped: 'collections-read-only', done: 0, left: 1 });
      chmodSync(dir, 0o755);
      expect((await runCheck()).job).toMatchObject({ stopped: null, done: 1, left: 0 });
    });

    it('forgets the reason of the last stop when a new check has nothing to take', async () => {
      useOnly({ 'a.csv': shared(1970) });
      chmodSync(dir, 0o555);
      expect((await runCheck()).job.stopped).toBe('collections-read-only');
      chmodSync(dir, 0o755);
      await fix('SHARED', 1970);
      expect((await runCheck()).job).toMatchObject({ stopped: null, left: 0 });
    });

    it('keeps a host choice made during the look-up of a song that MusicBrainz confirms', async () => {
      useOnly({ 'a.csv': shared(1970) });
      let release = (): void => undefined;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });

      musicBrainz.searchRecordings = async (title, artist) => {
        musicBrainz.asked.push(`${title}|${artist}`);
        await gate;

        return ANSWERS['Shared Song|Both'];
      };

      await call('POST', 'years/check');

      for (let i = 0; i < 100 && !musicBrainz.asked.length; i += 1) {
        await new Promise((r) => setTimeout(r, 5));
      }

      await fix('SHARED', 1970);
      release();
      expect((await untilIdle()).job).toMatchObject({ stopped: null, done: 1, total: 1, left: 0 });
      expect(read('a.csv')).toBe(WITH_STATUS + shared(1970, 'confirmed'));
    });

    it('does not confirm a year that somebody changed in the file during the look-up', async () => {
      useOnly({ 'a.csv': shared(1970) });

      musicBrainz.searchRecordings = async () => {
        save('a.csv', shared(1988));

        return ANSWERS['Shared Song|Both'];
      };

      expect((await runCheck()).job).toMatchObject({ stopped: null, done: 0, left: 1 });
      expect(read('a.csv')).toBe(WITH_STATUS + shared(1988));
    });

    it('lets the host change the year of an auto-confirmed song: the status becomes `confirmed`', async () => {
      useOnly({ 'a.csv': shared(1970, 'auto-confirmed') });
      await fix('SHARED', 1971);
      expect(read('a.csv')).toBe(WITH_STATUS + shared(1971, 'confirmed'));
      expect(await row('SHARED')).toMatchObject({ year: 1971, source: 'confirmed' });
    });
  });
});
