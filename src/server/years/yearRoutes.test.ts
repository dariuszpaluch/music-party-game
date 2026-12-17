import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { tmpdir } from 'os';
import path from 'path';

import type { SongsPage } from '../../shared/songs';
import type { YearsStatus } from '../../shared/years';
import { createApp, stopApp } from '../app';
import { KvStore } from '../core';
import { createFakeMusicBrainz } from './fakeMusicBrainz';
import type { MbRecording } from './musicBrainz';

const HOST = { 'Content-Type': 'application/json' };
const HEAD = 'card,artist,title,year,year_source,spotify\n';
const link = (id: string): string => `https://open.spotify.com/track/${id}`;
/** 0001 prints Printed (never looked up); 0002 has a clear one, an unknown one and a later-than-CSV one. */
const FILES = {
  'aaae0001.csv': `${HEAD}1,Printer,Printed,1970,card,${link('PRINTED')}\n`,
  'aaae0002.csv': `${HEAD}1,Printer,Printed,1999,spotify,${link('PRINTED')}
2,Jim Croce,Bad Bad Leroy Brown - 2004 Remaster,2004,spotify,${link('CLEAR')}
3,Nobody,Unknown Song,2010,spotify,${link('UNKNOWN')}
4,Late,Late Song,1990,spotify,${link('LATE')}\n`,
};
const hit = (title: string, artist: string, year: number): MbRecording => ({ title, artist, score: 100, year });
const ANSWERS = {
  'Bad Bad Leroy Brown - 2004 Remaster|Jim Croce': [
    hit('Bad, Bad Leroy Brown', 'Jim Croce', 1973),
    hit('Bad, Bad Leroy Brown', 'Jim Croce', 1973),
  ],
  'Late Song|Late': [hit('Late Song', 'Late', 1995)],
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
      decksDir: dir,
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

  /** Waits until the queue is worked off (it polls like the host screen). */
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

  const runCheck = async (trackIds?: string[]): Promise<YearsStatus> => {
    await call('POST', 'years/check', trackIds && { trackIds });

    return untilIdle();
  };

  const songs = async (query = '?deck=all'): Promise<SongsPage> =>
    (await (await call('GET', `songs${query}`)).json()) as SongsPage;
  const row = async (trackId: string) => (await songs('?deck=all')).items.find((item) => item.trackId === trackId)!;

  /** The host fixes a year in the song editor (the only way: it checks for a conflict). */
  const fix = async (trackId: string, year: number): Promise<Response> => {
    const { title, artist } = await row(trackId);

    return call('PUT', `songs/${trackId}`, { title, artist, year, confirmed: true });
  };

  it('has no route that saves a year without the conflict check', async () => {
    await runCheck();
    expect((await call('POST', 'years/UNKNOWN', { year: 2008 })).status).toBe(404);
    expect((await row('UNKNOWN')).unsure).toBe(true);
  });

  beforeEach(async () => {
    dir = mkdtempSync(path.join(tmpdir(), 'years-'));
    Object.entries(FILES).forEach(([name, text]) => writeFileSync(path.join(dir, name), text));
    store = new KvStore(':memory:');
    await start();
  });
  afterEach(async () => {
    stopApp(app);
    await stop();
    rmSync(dir, { recursive: true });
  });

  it('checks every track without a printed year and counts the unsure ones', async () => {
    const before = await years();
    expect(before.job).toEqual({
      running: false,
      done: 0,
      total: 3,
      unsure: 0,
      stopped: false,
      current: null,
      queued: [],
    });
    const after = await runCheck();
    expect(after.job).toEqual({ ...before.job, done: 3, unsure: 2 });
    const rows = (await songs()).items;
    expect(rows.filter(({ unsure }) => unsure).map(({ trackId }) => trackId)).toEqual(['UNKNOWN', 'LATE'].sort());
    expect(rows.find(({ trackId }) => trackId === 'CLEAR')).toMatchObject({ year: 1973, source: 'musicbrainz' });
    // The printed track is never asked
    expect(musicBrainz.asked.some((asked) => asked.startsWith('Printed|'))).toBe(false);
  });

  it('leaves out a track the deck file has no title, artist or year for: the game looks it up', async () => {
    appendFileSync(path.join(dir, 'aaae0002.csv'), `5,,,,,${link('LINKONLY')}\n6,Some,Song,,,${link('NOYEAR')}\n`);
    expect((await years()).job.total).toBe(3);
    expect((await runCheck()).job.done).toBe(3);
    expect((await call('POST', 'years/check', { trackIds: ['LINKONLY'] })).status).toBe(404);
  });

  it('checks only the listed tracks, and again one that has a result ("Ponów")', async () => {
    await runCheck(['LATE']);
    expect(musicBrainz.asked).toEqual(['Late Song|Late']);
    expect((await years()).job).toMatchObject({ done: 1, unsure: 1 });

    // MusicBrainz now agrees with the CSV
    musicBrainz.searchRecordings = async (title, artist) => {
      musicBrainz.asked.push(`${title}|${artist}`);

      return [hit('Late Song', 'Late', 1990)];
    };

    const again = await runCheck(['LATE']);
    expect(musicBrainz.asked).toEqual(['Late Song|Late', 'Late Song|Late']);
    expect(again.job).toMatchObject({ done: 1, unsure: 0 });
    expect((await songs()).items.find(({ trackId }) => trackId === 'LATE')).toMatchObject({
      source: 'musicbrainz',
      unsure: false,
    });
    // "Sprawdź niesprawdzone" leaves the checked one alone
    await runCheck();
    expect(musicBrainz.asked.filter((asked) => asked.startsWith('Late Song'))).toHaveLength(2);
  });

  it('never looks up a printed track or a hand-fixed one, even when it is listed', async () => {
    await fix('UNKNOWN', 2008);
    await runCheck(['PRINTED', 'UNKNOWN']);
    expect(musicBrainz.asked).toEqual([]);
    expect(await (await call('POST', 'years/check', { trackIds: ['NOPE'] })).status).toBe(404);
    expect((await call('POST', 'years/check', { trackIds: 'x' })).status).toBe(400);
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

    // The tracks are asked in file order: CLEAR first, then UNKNOWN, LATE
    for (let i = 0; i < 100 && !(await years()).job.current; i += 1) {
      await new Promise((r) => setTimeout(r, 5));
    }

    const running = (await years()).job;
    expect(running.current).toEqual({
      trackId: 'CLEAR',
      title: 'Bad Bad Leroy Brown - 2004 Remaster',
      artist: 'Jim Croce',
    });
    expect(running.queued).toEqual(['UNKNOWN', 'LATE']);
    // A track that waits or runs is not queued twice
    expect(
      ((await (await call('POST', 'years/check', { trackIds: ['CLEAR', 'LATE'] })).json()) as YearsStatus).job.queued,
    ).toEqual(['UNKNOWN', 'LATE']);

    const stopped = (await (await call('POST', 'years/stop')).json()) as YearsStatus;
    expect(stopped.job.queued).toEqual([]);
    release();
    const idle = await untilIdle();
    expect(musicBrainz.asked).toEqual(['Bad Bad Leroy Brown - 2004 Remaster|Jim Croce']);
    expect(idle.job).toMatchObject({ done: 1, running: false, stopped: false, current: null });
  });

  it('does not ask again for tracks that are done or fixed, also after a restart', async () => {
    await runCheck();
    await fix('UNKNOWN', 2008);
    expect(musicBrainz.asked).toHaveLength(3);
    await stop();
    await start();
    const again = await runCheck();
    expect(musicBrainz.asked).toEqual([]);
    expect(again.job).toMatchObject({ done: 3, unsure: 1 });
  });

  it('continues with the missing tracks after a stop and keeps what was saved', async () => {
    musicBrainz.searchRecordings = async (title, artist) => {
      if (title === 'Late Song') {
        throw new Error('network down');
      }

      return ANSWERS[`${title}|${artist}` as keyof typeof ANSWERS] ?? [];
    };

    const stopped = await runCheck();
    expect(stopped.job).toMatchObject({ done: 2, total: 3, stopped: true });
    await stop();
    await start();
    const finished = await runCheck();
    expect(musicBrainz.asked).toEqual(['Late Song|Late']);
    expect(finished.job).toMatchObject({ done: 3, stopped: false });
  });

  it('keeps a hand fix made while the request for that track runs', async () => {
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    musicBrainz.searchRecordings = async () => {
      await gate;

      return [hit('Bad, Bad Leroy Brown', 'Jim Croce', 1973)];
    };

    await call('POST', 'years/check', { trackIds: ['CLEAR'] });

    for (let i = 0; i < 100 && !(await years()).job.current; i += 1) {
      await new Promise((r) => setTimeout(r, 5));
    }

    await fix('CLEAR', 1999);
    release();
    await untilIdle();
    expect((await songs()).items.find(({ trackId }) => trackId === 'CLEAR')).toMatchObject({
      year: 1999,
      source: 'manual',
    });
  });

  it('an error stops the check and drops the queue, and the next check starts again from the missing tracks', async () => {
    musicBrainz.searchRecordings = async () => {
      throw new Error('network down');
    };

    const stopped = await runCheck();
    expect(stopped.job).toMatchObject({ done: 0, stopped: true, running: false, queued: [], current: null });
    // The host starts it again: the flag is cleared and the whole queue is worked off
    musicBrainz.searchRecordings = async (title, artist) => ANSWERS[`${title}|${artist}` as keyof typeof ANSWERS] ?? [];
    const again = await runCheck();
    expect(again.job).toMatchObject({ done: 3, stopped: false, queued: [] });
  });

  it('reads the CSV files once for the polls of the host screen, and again at a check', async () => {
    await years();
    appendFileSync(path.join(dir, 'aaae0002.csv'), `5,New,New Song,2001,spotify,${link('NEW')}\n`);
    expect((await years()).job.total).toBe(3);
    expect((await runCheck()).job.total).toBe(4);
  });

  it('a fixed year leaves the unsure tab; a bad year or track is refused', async () => {
    await runCheck();
    expect((await songs('?deck=all&tab=unsure')).total).toBe(2);
    await fix('UNKNOWN', 2008);
    const left = await songs('?deck=all&tab=unsure');
    expect(left.items.map(({ trackId }) => trackId)).toEqual(['LATE']);
    expect(left.unsure).toBe(1);
    expect((await years()).job.unsure).toBe(1);
    expect((await fix('UNKNOWN', 12)).status).toBe(400);
    expect((await call('PUT', 'songs/UNKNOWN', { title: 'a', artist: 'b', year: 'x' })).status).toBe(400);
    expect((await call('PUT', 'songs/NOPE', { title: 'a', artist: 'b', year: 2000 })).status).toBe(404);
  });

  it('looks up an edited title and artist, and says them in the "Sprawdzam" status', async () => {
    musicBrainz.searchRecordings = async (title, artist) => {
      musicBrainz.asked.push(`${title}|${artist}`);

      return [];
    };

    await call('POST', 'years/check', { trackIds: ['UNKNOWN'] });
    await untilIdle();
    await call('PUT', 'songs/UNKNOWN', { title: 'Unknown Fixed', artist: 'Somebody', year: 2010 });
    await runCheck(['UNKNOWN']);
    expect(musicBrainz.asked).toEqual(['Unknown Song|Nobody', 'Unknown Fixed|Somebody']);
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

    expect((await years()).job.queued).toEqual(['UNKNOWN', 'LATE']);
    // Saved while queued: it leaves the queue. Saved while running (CLEAR): the answer must not replace it.
    await call('PUT', 'songs/UNKNOWN', { title: 'Unknown Song', artist: 'Nobody', year: 2011 });
    await call('PUT', 'songs/CLEAR', { title: 'Bad Bad Leroy Brown - 2004 Remaster', artist: 'Jim Croce', year: 2005 });
    expect((await years()).job.queued).toEqual(['LATE']);
    release();
    await untilIdle();
    expect(musicBrainz.asked).toEqual(['Bad Bad Leroy Brown - 2004 Remaster|Jim Croce', 'Late Song|Late']);
    expect(await row('CLEAR')).toMatchObject({ year: 2005, source: 'manual' });
    expect(await row('UNKNOWN')).toMatchObject({ year: 2011, source: 'manual' });
  });

  it('a queued "Ponów" of a song whose MusicBrainz year the host picks meanwhile is dropped', async () => {
    await runCheck(['LATE']);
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
    await call('POST', 'years/check', { trackIds: ['CLEAR', 'LATE'] });

    for (let i = 0; i < 100 && !(await years()).job.current; i += 1) {
      await new Promise((r) => setTimeout(r, 5));
    }

    expect((await years()).job.queued).toEqual(['LATE']);
    await call('PUT', 'songs/LATE', { title: 'Late Song', artist: 'Late', year: 1995 });
    release();
    await untilIdle();
    expect(musicBrainz.asked).toEqual(['Bad Bad Leroy Brown - 2004 Remaster|Jim Croce']);
    expect(await row('LATE')).toMatchObject({ year: 1995, source: 'musicbrainz', unsure: false });
  });

  describe('song editor save (PUT /songs/:trackId)', () => {
    const save = (trackId: string, body: object) => call('PUT', `songs/${trackId}`, body);

    it('offers the CSV year, the MusicBrainz year, the reason and the conflict to the editor', async () => {
      await runCheck();
      expect(await row('LATE')).toMatchObject({
        csvYear: 1990,
        mbYear: 1995,
        reason: 'later-than-csv',
        conflict: true,
        unsure: true,
      });
      // No MusicBrainz year to pick: unsure, but not a conflict
      expect(await row('UNKNOWN')).toMatchObject({ reason: 'no-match', conflict: false, unsure: true });
    });

    it('refuses a conflicting year that is neither the MusicBrainz year nor confirmed, and saves nothing', async () => {
      await runCheck();
      const refused = await save('LATE', { title: 'New Title', artist: 'Late', year: 1990 });
      expect([refused.status, ((await refused.json()) as { error: string }).error]).toEqual([409, 'year-conflict']);
      expect(await row('LATE')).toMatchObject({ title: 'Late Song', year: 1990, unsure: true });
    });

    it('takes the MusicBrainz year as MusicBrainz, and a confirmed year as manual', async () => {
      await runCheck();
      expect((await save('LATE', { title: 'Late Song', artist: 'Late', year: 1995 })).status).toBe(204);
      expect(await row('LATE')).toMatchObject({ year: 1995, source: 'musicbrainz', unsure: false, conflict: false });
      expect((await save('UNKNOWN', { title: 'Unknown', artist: 'Nobody', year: 2010, confirmed: true })).status).toBe(
        204,
      );
      expect(await row('UNKNOWN')).toMatchObject({ title: 'Unknown', year: 2010, source: 'manual', unsure: false });
      expect((await years()).job.unsure).toBe(0);
    });

    it('fixes a printed-card year, and edits the text of a song that was never checked', async () => {
      expect((await save('PRINTED', { title: 'Printed Fixed', artist: 'Printer', year: 1971 })).status).toBe(204);
      expect(await row('PRINTED')).toMatchObject({ title: 'Printed Fixed', year: 1971, source: 'manual' });
      // Text only: the year entry stays unchecked
      await save('CLEAR', { title: 'Clear Edited', artist: 'Jim Croce', year: 2004 });
      expect(await row('CLEAR')).toMatchObject({ title: 'Clear Edited', year: 2004, source: 'spotify', unsure: false });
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
});
