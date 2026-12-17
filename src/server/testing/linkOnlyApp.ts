import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { tmpdir } from 'os';
import path from 'path';

import { createApp, stopApp, type AppOptions } from '../app';
import { KvStore } from '../core';
import { createGameDocument } from '../game/gameStore';
import { createFakeMusic } from '../music/fakeMusic';
import type { MusicBackend } from '../music/musicPlayer';

export const LINK_ONLY_IDS = ['L01', 'L02', 'L03', 'L04', 'L05', 'L06', 'L07', 'L08'];

/** A running app whose only deck file holds Spotify links (test helper). `music` can be replaced to fake Spotify answers. */
export const startLinkOnlyApp = async ({
  music = createFakeMusic(),
  ids = LINK_ONLY_IDS,
  store = new KvStore(':memory:'),
  log,
  covers,
}: {
  music?: MusicBackend;
  ids?: string[];
  store?: KvStore;
  log?: (line: string) => void;
  covers?: AppOptions['covers'];
} = {}) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'link-only-'));
  writeFileSync(
    path.join(dir, 'links.csv'),
    `spotify\n${ids.map((id) => `https://open.spotify.com/track/${id}`).join('\n')}\n`,
  );
  const app = createApp({
    store,
    rootDir: path.join(__dirname, '../..'),
    version: 'test',
    pageAssets: () => ({ js: '/x.js', css: [] }),
    music,
    decksDir: dir,
    random: () => 0,
    stealMs: 0,
    log,
    covers,
  });
  const server = await new Promise<Server>((resolve) => {
    const listening = app.listen(0, () => resolve(listening));
  });
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const send = (method: string, route: string, body: unknown = {}, headers: Record<string, string> = {}) =>
    fetch(`${url}/api${route}`, {
      method,
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  const post = (route: string, body?: unknown, headers?: Record<string, string>) => send('POST', route, body, headers);

  const login = async (): Promise<void> => {
    const toSpotify = await fetch(`${url}/api/host/spotify/login`, { redirect: 'manual' });
    const callback = new URL(toSpotify.headers.get('location')!);
    await fetch(`${url}${callback.pathname}${callback.search}`, { redirect: 'manual' });
  };

  /** Two players, the host logged in, a speaker picked. */
  const readyToStart = async (): Promise<void> => {
    await post('/join', { name: 'Kasia' });
    await post('/join', { name: 'Ola' });
    await login();
    await post('/host/music/speaker', { deviceId: 'sonos-salon' });
  };

  return {
    app,
    store,
    url,
    post,
    send,
    readyToStart,
    stored: () => createGameDocument(store).get(),
    stop: async (): Promise<void> => {
      stopApp(app);
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      store.close();
      rmSync(dir, { recursive: true });
    },
  };
};
