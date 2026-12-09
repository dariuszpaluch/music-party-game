import { KvStore } from '@home/core';
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { tmpdir } from 'os';
import path from 'path';

import type { YearsStatus } from '../../shared/years';
import { createApp } from '../app';
import { createFakeMusicBrainz } from './fakeMusicBrainz';
import type { MbRecording } from './musicBrainz';

const HOST_KEY = 'test-host-key';
const HOST = { Cookie: `music-party-host=${HOST_KEY}`, 'Content-Type': 'application/json' };
const HEAD = 'card,artist,title,year,year_source,spotify\n';
const link = (id: string): string => `https://open.spotify.com/track/${id}`;
/** 0001 prints Printed (never looked up); 0002 has a clear one, an unknown one and a later-than-CSV one. */
const FILES = {
  'aaae0001-a.csv': `${HEAD}1,Printer,Printed,1970,card,${link('PRINTED')}\n`,
  'aaae0002-b.csv': `${HEAD}1,Printer,Printed,1999,spotify,${link('PRINTED')}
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
  let server: Server;
  let url: string;
  let dir: string;
  let store: KvStore;
  let musicBrainz: ReturnType<typeof createFakeMusicBrainz>;

  const start = async (): Promise<void> => {
    musicBrainz = createFakeMusicBrainz(ANSWERS);
    const app = createApp({
      store,
      rootDir: path.join(__dirname, '../..'),
      hostKey: HOST_KEY,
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
  /** Starts the check and waits until it ends (it polls like the host screen). */
  const runCheck = async (): Promise<YearsStatus> => {
    await call('POST', 'years/check');
    for (let i = 0; i < 100; i += 1) {
      const status = await years();
      if (!status.job.running) return status;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error('check did not end');
  };

  beforeEach(async () => {
    dir = mkdtempSync(path.join(tmpdir(), 'years-'));
    Object.entries(FILES).forEach(([name, text]) => writeFileSync(path.join(dir, name), text));
    store = new KvStore(':memory:');
    await start();
  });
  afterEach(async () => {
    await stop();
    rmSync(dir, { recursive: true });
  });

  it('checks every track without a printed year and lists the unsure ones', async () => {
    const before = await years();
    expect(before.job).toEqual({ running: false, done: 0, total: 3, unsure: 0, stopped: false });
    const after = await runCheck();
    expect(after.job).toEqual({ running: false, done: 3, total: 3, unsure: 2, stopped: false });
    expect(after.unsure).toEqual([
      { trackId: 'UNKNOWN', artist: 'Nobody', title: 'Unknown Song', csvYear: 2010, reason: 'no-match' },
      { trackId: 'LATE', artist: 'Late', title: 'Late Song', csvYear: 1990, mbYear: 1995, reason: 'later-than-csv' },
    ]);
    // The printed track is never asked
    expect(musicBrainz.asked.some((asked) => asked.startsWith('Printed|'))).toBe(false);
  });

  it('does not ask again for tracks that are done or fixed, also after a restart', async () => {
    await runCheck();
    await call('POST', 'years/UNKNOWN', { year: 2008 });
    expect(musicBrainz.asked).toHaveLength(3);
    await stop();
    await start();
    const again = await runCheck();
    expect(musicBrainz.asked).toEqual([]);
    expect(again.job).toMatchObject({ done: 3, unsure: 1 });
  });

  it('continues with the missing tracks after a stop and keeps what was saved', async () => {
    musicBrainz.searchRecordings = async (title, artist) => {
      if (title === 'Late Song') throw new Error('network down');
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

  it('reads the CSV files once for the polls of the host screen, and again at a check', async () => {
    await years();
    appendFileSync(path.join(dir, 'aaae0002-b.csv'), `5,New,New Song,2001,spotify,${link('NEW')}\n`);
    expect((await years()).job.total).toBe(3);
    expect((await runCheck()).job.total).toBe(4);
  });

  it('a fixed year leaves the unsure list; a bad year or track is refused', async () => {
    await runCheck();
    const fixed = (await (await call('POST', 'years/UNKNOWN', { year: 2008 })).json()) as YearsStatus;
    expect(fixed.unsure.map(({ trackId }) => trackId)).toEqual(['LATE']);
    expect((await call('POST', 'years/UNKNOWN', { year: 12 })).status).toBe(400);
    expect((await call('POST', 'years/UNKNOWN', { year: 'x' })).status).toBe(400);
    expect((await call('POST', 'years/NOPE', { year: 2000 })).status).toBe(404);
  });

  it('is host only', async () => {
    expect((await call('GET', 'years', undefined, {})).status).toBe(403);
    expect((await call('POST', 'years/check', undefined, {})).status).toBe(403);
    expect((await call('POST', 'years/LATE', { year: 1990 }, { 'Content-Type': 'application/json' })).status).toBe(403);
  });
});
