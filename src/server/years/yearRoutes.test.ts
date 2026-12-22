import { appendFileSync, chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { tmpdir } from 'os';
import path from 'path';

import type { SongsPage } from '../../shared/songs';
import type { YearsStatus } from '../../shared/years';
import { createApp, stopApp } from '../app';
import { KvStore } from '../core';
import { createSongEdits } from '../songs/songEdits';
import { createFakeMusicBrainz } from './fakeMusicBrainz';
import type { MbRecording } from './musicBrainz';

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

describe('year routes (fake MusicBrainz)', () => {
  let app: ReturnType<typeof createApp>;
  let server: Server;
  let url: string;
  let dir: string;
  let store: KvStore;
  let musicBrainz: ReturnType<typeof createFakeMusicBrainz>;

  const start = async (): Promise<void> => {
    musicBrainz = createFakeMusicBrainz(ANSWERS);
    app = createApp({
      store,
      rootDir: path.join(__dirname, '../..'),
      version: 'test',
      pageAssets: () => ({ js: '/x.js', css: [] }),
      collectionsDir: dir,
      musicBrainz,
    });
    server = await new Promise<Server>((resolve) => {
      const listening = app.listen(0, () => resolve(listening));
    });
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  };

  const stop = async (): Promise<void> => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  };

  const call = (method: string, route: string, body?: unknown, headers: Record<string, string> = HOST) =>
    fetch(`${url}/api/host/${route}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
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

  const runCheck = async (spotifyIds?: string[]): Promise<YearsStatus> => {
    await call('POST', 'years/check', spotifyIds && { spotifyIds });

    return untilIdle();
  };

  const songs = async (query = '?collection=all'): Promise<SongsPage> =>
    (await (await call('GET', `songs${query}`)).json()) as SongsPage;
  const row = async (spotifyId: string) =>
    (await songs('?collection=all')).items.find((item) => item.spotifyId === spotifyId)!;

  const fix = async (spotifyId: string, year: number): Promise<Response> => {
    const { title, artist } = await row(spotifyId);

    return call('PUT', `songs/${spotifyId}`, { title, artist, year });
  };

  beforeEach(async () => {
    dir = mkdtempSync(path.join(tmpdir(), 'years-'));
    Object.entries(FILES).forEach(([name, text]) => writeFileSync(path.join(dir, name), text));
    store = new KvStore(':memory:');
    await start();
  });
  afterEach(async () => {
    stopApp(app);
    await stop();
    chmodSync(dir, 0o755);
    rmSync(dir, { recursive: true });
  });

  it('starts no check by itself: not at the start, not when the TV reads the status or the song list', async () => {
    await years();
    await songs();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(musicBrainz.asked).toEqual([]);
    expect((await years()).job).toMatchObject({ running: false, done: 0, queued: [] });
    await stop();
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
      current: null,
      queued: [],
    });
    const after = await runCheck();
    expect(after.job).toEqual({ ...before.job, done: 4, left: 0, unsure: 2 });
    const rows = (await songs()).items;
    expect(rows.filter(({ unsure }) => unsure).map(({ spotifyId }) => spotifyId)).toEqual(['NEWER', 'CLEAR']);
    expect(rows.find(({ spotifyId }) => spotifyId === 'CLEAR')).toMatchObject({
      year: 2004,
      source: 'csv',
      originalYear: 1973,
      isChecked: true,
    });
    expect(rows.find(({ spotifyId }) => spotifyId === 'SHARED')).toMatchObject({
      year: 1970,
      source: 'auto-confirmed',
      originalYear: 1970,
      unsure: false,
      isChecked: true,
    });
    expect(musicBrainz.asked.filter((asked) => asked === 'Shared Song|Both')).toHaveLength(1);
  });

  it('leaves out a song the collection file has no title, artist or year for: the game looks it up', async () => {
    appendFileSync(path.join(dir, 'fx-mixed.csv'), `,,,${link('LINKONLY')}\nSome,Song,,${link('NOYEAR')}\n`);
    expect((await years()).job.total).toBe(4);
    expect((await runCheck()).job.done).toBe(4);
    expect((await call('POST', 'years/check', { spotifyIds: ['LINKONLY'] })).status).toBe(200);
    expect(musicBrainz.asked).toHaveLength(4);
  });

  it('checks only the listed songs, and again one that has a result ("Ponów")', async () => {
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
    expect((await songs()).items.find(({ spotifyId }) => spotifyId === 'NEWER')).toMatchObject({
      source: 'auto-confirmed',
      unsure: false,
    });
    await runCheck();
    expect(musicBrainz.asked.filter((asked) => asked.startsWith('Newer Song'))).toHaveLength(2);
  });

  it('never looks up a song with a Confirmed year, even when it is listed', async () => {
    await fix('UNKNOWN', 2008);
    await runCheck(['UNKNOWN']);
    expect(musicBrainz.asked).toEqual([]);
    expect(await (await call('POST', 'years/check', { spotifyIds: ['NOPE'] })).status).toBe(200);
    expect(musicBrainz.asked).toEqual([]);
    expect((await call('POST', 'years/check', { spotifyIds: 'x' })).status).toBe(400);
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

    for (let i = 0; i < 100 && !(await years()).job.current; i += 1) {
      await new Promise((r) => setTimeout(r, 5));
    }

    const running = (await years()).job;
    expect(running.current).toEqual({
      spotifyId: 'CLEAR',
      title: 'Bad Bad Leroy Brown - 2004 Remaster',
      artist: 'Jim Croce',
    });
    expect(running.queued).toEqual(['UNKNOWN', 'NEWER', 'SHARED']);
    expect(
      ((await (await call('POST', 'years/check', { spotifyIds: ['CLEAR', 'NEWER'] })).json()) as YearsStatus).job
        .queued,
    ).toEqual(['UNKNOWN', 'NEWER', 'SHARED']);

    const stopped = (await (await call('POST', 'years/stop')).json()) as YearsStatus;
    expect(stopped.job.queued).toEqual([]);
    release();
    const idle = await untilIdle();
    expect(musicBrainz.asked).toEqual(['Bad Bad Leroy Brown - 2004 Remaster|Jim Croce']);
    expect(idle.job).toMatchObject({ done: 1, running: false, stopped: null, current: null });
  });

  it('keeps the result of a song that MusicBrainz does not confirm only in memory; a Confirmed year is never checked again', async () => {
    await runCheck();
    await fix('UNKNOWN', 2008);
    expect(musicBrainz.asked).toHaveLength(4);
    expect(await runCheck()).toMatchObject({ job: { done: 3, total: 3 } });
    expect(musicBrainz.asked).toHaveLength(4);
    await stop();
    await start();
    expect((await years()).job).toMatchObject({ done: 1, total: 3, left: 2, unsure: 0 });
    expect((await songs('?collection=all&tab=unsure')).total).toBe(0);
    const again = await runCheck();
    expect(musicBrainz.asked).toEqual(['Bad Bad Leroy Brown - 2004 Remaster|Jim Croce', 'Newer Song|Newer']);
    expect(again.job).toMatchObject({ done: 3, unsure: 2 });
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
    expect(stopped.job).toMatchObject({ done: 2, total: 4, stopped: 'look-up-failed' });
    musicBrainz.asked.length = 0;
    musicBrainz.searchRecordings = answer;
    const finished = await runCheck();
    expect(musicBrainz.asked).toEqual(['Newer Song|Newer', 'Shared Song|Both']);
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

    await call('POST', 'years/check', { spotifyIds: ['CLEAR'] });

    for (let i = 0; i < 100 && !(await years()).job.current; i += 1) {
      await new Promise((r) => setTimeout(r, 5));
    }

    await fix('CLEAR', 1999);
    release();
    await untilIdle();
    expect((await songs()).items.find(({ spotifyId }) => spotifyId === 'CLEAR')).toMatchObject({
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
      current: null,
    });
    musicBrainz.searchRecordings = async (title, artist) => ANSWERS[`${title}|${artist}` as keyof typeof ANSWERS] ?? [];
    const again = await runCheck();
    expect(again.job).toMatchObject({ done: 4, stopped: null, queued: [] });
  });

  it('reads the CSV files once for the polls of the TV, and again at a check', async () => {
    await years();
    appendFileSync(path.join(dir, 'fx-mixed.csv'), `New,New Song,2001,${link('NEW')}\n`);
    expect((await years()).job.total).toBe(4);
    expect((await runCheck()).job.total).toBe(5);
  });

  it('a fixed year leaves the unsure tab; a bad year or song is refused', async () => {
    await runCheck();
    expect((await songs('?collection=all&tab=unsure')).total).toBe(2);
    await fix('NEWER', 2008);
    const left = await songs('?collection=all&tab=unsure');
    expect(left.items.map(({ spotifyId }) => spotifyId)).toEqual(['CLEAR']);
    expect(left.unsure).toBe(1);
    expect((await years()).job.unsure).toBe(1);
    expect((await fix('UNKNOWN', 12)).status).toBe(400);
    expect((await call('PUT', 'songs/UNKNOWN', { title: 'a', artist: 'b', year: 'x' })).status).toBe(400);
    expect((await call('PUT', 'songs/NOPE', { title: 'a', artist: 'b', year: 2000 })).status).toBe(404);
  });

  it('looks up the edited title and artist of a song with no Confirmed year', async () => {
    await stop();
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

    await call('POST', 'years/check');

    for (let i = 0; i < 100 && !(await years()).job.current; i += 1) {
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

  it('a queued "Ponów" of a song whose MusicBrainz year the host chooses meanwhile is dropped', async () => {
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
    await call('POST', 'years/check', { spotifyIds: ['CLEAR', 'NEWER'] });

    for (let i = 0; i < 100 && !(await years()).job.current; i += 1) {
      await new Promise((r) => setTimeout(r, 5));
    }

    expect((await years()).job.queued).toEqual(['NEWER']);
    await call('PUT', 'songs/NEWER', { title: 'Newer Song', artist: 'Newer', year: 1995 });
    release();
    await untilIdle();
    expect(musicBrainz.asked).toEqual(['Bad Bad Leroy Brown - 2004 Remaster|Jim Croce']);
    expect(await row('NEWER')).toMatchObject({ year: 1995, source: 'confirmed', unsure: false });
  });

  describe('the host decides an Unsure year', () => {
    const save = (spotifyId: string, body: object) => call('PUT', `songs/${spotifyId}`, body);
    const csv = (): string => readFileSync(path.join(dir, 'fx-mixed.csv'), 'utf8');

    it('shows the Original year and the reason; the year of the file stays the year of the game', async () => {
      await runCheck();
      expect(await row('NEWER')).toMatchObject({
        year: 1990,
        originalYear: 1995,
        reason: 'later-than-collection',
        unsure: true,
        isChecked: true,
      });
      expect(await row('UNKNOWN')).toMatchObject({ year: 2010, reason: 'no-match', unsure: false, isChecked: true });
    });

    it('"Zostaw" writes `confirmed`: the warning goes and the song is never checked again', async () => {
      await runCheck();
      expect((await call('PUT', 'songs/NEWER/year', { year: 1990 })).status).toBe(204);
      expect(csv()).toContain(`Newer,Newer Song,1990,${link('NEWER')},confirmed`);
      expect(await row('NEWER')).toMatchObject({ year: 1990, source: 'confirmed', unsure: false, isChecked: false });
      expect((await years()).job).toMatchObject({ total: 3, unsure: 1 });
      musicBrainz.asked.length = 0;
      await runCheck(['NEWER']);
      expect(musicBrainz.asked).toEqual([]);
    });

    it('a typed year writes the year and `confirmed`', async () => {
      await runCheck();
      expect((await save('NEWER', { title: 'Newer Song', artist: 'Newer', year: 1995 })).status).toBe(204);
      expect(csv()).toContain(`Newer,Newer Song,1995,${link('NEWER')},confirmed`);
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
      await stop();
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

    it('stops when the change log cannot be written, and no year changes', async () => {
      useOnly({ 'a.csv': shared(1970), 'b.csv': shared(1985) });
      mkdirSync(path.join(dir, 'year-changes.log'));
      expect((await runCheck()).job).toMatchObject({ stopped: 'year-not-written', left: 1, queued: [], current: null });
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

      expect((await runCheck()).job).toMatchObject({ stopped: 'year-not-written', done: 0, left: 1, current: null });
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
      expect((await untilIdle()).job).toMatchObject({ stopped: null, total: 0, left: 0 });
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
