import { KvStore } from '@home/core';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import path from 'path';

import type { HostView, JoinLink, PlayerView, Seat } from '../shared/game';
import { createApp, NAME } from './app';

const HOST_KEY = 'test-host-key';
const PAGE_ASSETS = { js: '/public/assets/app-test.js', css: ['/public/assets/app-test.css'] };
const HOST_COOKIE = `music-party-host=${HOST_KEY}`;

type Stream = { next: () => Promise<unknown>; close: () => void };

describe('app', () => {
  let store: KvStore;
  let server: Server;
  let url: string;
  const streams: Stream[] = [];

  /**
   * Starts the app over the test store (again after a "restart").
   * @param publicUrl - Optional MUSIC_PARTY_PUBLIC_URL.
   */
  const start = async (publicUrl?: string): Promise<void> => {
    // src/ holds views/ like build/ does; the bundle URLs are fixed, so no Vite build is needed
    const app = createApp({
      store,
      rootDir: path.join(__dirname, '..'),
      hostKey: HOST_KEY,
      publicUrl,
      version: 'test',
      pageAssets: () => PAGE_ASSETS,
      decksDir: path.join(__dirname, 'decks/fixtures'),
    });
    server = await new Promise<Server>((resolve) => {
      const listening = app.listen(0, () => resolve(listening));
    });
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  };
  const stop = async (): Promise<void> => {
    streams.splice(0).forEach((stream) => stream.close());
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  };

  beforeEach(async () => {
    store = new KvStore(':memory:');
    await start();
  });
  afterEach(async () => {
    await stop();
    store.close();
  });

  const get = (path: string, headers: Record<string, string> = {}) =>
    fetch(`${url}${path}`, { headers, redirect: 'manual' });
  const join = (name: string) =>
    fetch(`${url}/api/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
  const seatOf = async (name: string): Promise<Seat> => {
    const res = await join(name);
    expect(res.status).toBe(200);
    return (await res.json()) as Seat;
  };

  /**
   * Opens an SSE stream and reads its `view` events one by one.
   * @param path - Stream URL.
   * @param headers - Request headers (the host cookie).
   */
  const openStream = async (path: string, headers: Record<string, string> = {}): Promise<Stream> => {
    const abort = new AbortController();
    const res = await fetch(`${url}${path}`, { headers, signal: abort.signal });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    const next = async (): Promise<unknown> => {
      for (;;) {
        const match = buffer.match(/event: view\ndata: (.*)\n\n/);
        if (match?.index !== undefined) {
          buffer = buffer.slice(match.index + match[0].length);
          return JSON.parse(match[1]);
        }
        const { value, done } = await reader.read();
        if (done) throw new Error('stream ended');
        buffer += decoder.decode(value, { stream: true });
      }
    };
    const stream = { next, close: () => abort.abort() };
    streams.push(stream);
    return stream;
  };

  it('answers /healthz and renders the page shell for the phone', async () => {
    expect(await (await get('/healthz')).json()).toMatchObject({ status: 'ok', app: NAME });
    const page = await get('/');
    expect(page.status).toBe(200);
    expect(await page.text()).toContain(PAGE_ASSETS.js);
  });

  describe('host access', () => {
    it('refuses the host page and the host API without the key', async () => {
      expect((await get('/host')).status).toBe(403);
      expect((await get('/host?key=wrong')).status).toBe(403);
      expect((await get('/host', { Cookie: 'music-party-host=wrong' })).status).toBe(403);
      expect((await get('/api/host/events')).status).toBe(403);
      expect((await get('/api/host/join')).status).toBe(403);
    });

    it('answers a guest who opens the host page with a small HTML page, and the API with JSON', async () => {
      const page = await get('/host', { Accept: 'text/html' });
      expect(page.status).toBe(403);
      expect(page.headers.get('content-type')).toMatch(/text\/html/);
      const html = await page.text();
      expect(html).toContain('Ten ekran jest tylko dla gospodarza');
      expect(html).toContain('This screen is for the host only');
      expect(html).toContain('href="/"');
      expect((await get('/host?key=wrong', { Accept: 'text/html' })).headers.get('content-type')).toMatch(/html/);
      const api = await get('/api/host/join', { Accept: 'text/html' });
      expect(api.status).toBe(403);
      expect(await api.json()).toEqual({ error: 'host-only' });
    });

    it('remembers the host link in an HttpOnly cookie and drops the key from the address', async () => {
      const res = await get(`/host?key=${HOST_KEY}`);

      expect(res.status).toBe(303);
      expect(res.headers.get('location')).toBe('/host');
      expect(res.headers.get('set-cookie')).toMatch(/^music-party-host=test-host-key;.*HttpOnly/);
      const page = await get('/host', { Cookie: HOST_COOKIE });
      expect(page.status).toBe(200);
      expect(await page.text()).toContain(PAGE_ASSETS.js);
    });

    it('gives the host the join link and its QR code, from the request origin by default', async () => {
      const link = (await (await get('/api/host/join', { Cookie: HOST_COOKIE })).json()) as JoinLink;

      expect(link.url).toBe(`${url}/`);
      expect(link.qrSvg).toMatch(/^<svg/);
    });

    it('takes the join link from MUSIC_PARTY_PUBLIC_URL when it is set', async () => {
      await stop();
      await start('https://music-party.home.example');

      const link = (await (await get('/api/host/join', { Cookie: HOST_COOKIE })).json()) as JoinLink;

      expect(link.url).toBe('https://music-party.home.example/');
    });
  });

  describe('join', () => {
    it('seats a player and gives the phone its view by token', async () => {
      const seat = await seatOf(' Tomek ');

      const res = await get('/api/player/view', { 'X-Player-Token': seat.token });
      expect(res.status).toBe(200);
      const view = (await res.json()) as PlayerView;
      expect(view.me).toEqual({
        id: seat.playerId,
        name: 'Tomek',
        color: '#5CC8FF',
        phone: true,
        tokens: 2,
        timeline: [],
        stats: { steals: 0, right: 0 },
      });
      expect(view.players).toHaveLength(1);
      expect(JSON.stringify(view)).not.toContain(seat.token);
    });

    it.each([
      ['', 'name-empty'],
      ['Abcdefghijklmnopq', 'name-too-long'],
    ])('refuses the name %j with %s', async (name, error) => {
      const res = await join(name);

      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error });
    });

    it('refuses a name that is taken, ignoring case and Polish letters', async () => {
      await seatOf('Łukasz');

      const res = await join('LUKASZ');
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'name-taken' });
    });

    it('answers 404 for an unknown token, so the phone shows the join form', async () => {
      expect((await get('/api/player/view', { 'X-Player-Token': 'nope' })).status).toBe(404);
      expect((await get('/api/player/view')).status).toBe(404);
      expect((await get('/api/player/events?token=nope')).status).toBe(404);
    });
  });

  describe('live views and reconnect', () => {
    it('pushes a fresh view to the host and the phones when a player joins', async () => {
      const host = await openStream('/api/host/events', { Cookie: HOST_COOKIE });
      expect(await host.next()).toEqual({
        phase: 'lobby',
        players: [],
        table: null,
        problem: null,
        target: 10,
        standings: null,
        undo: null,
      });
      const kasia = await seatOf('Kasia');
      expect(((await host.next()) as HostView).players.map((p) => p.name)).toEqual(['Kasia']);
      const phone = await openStream(`/api/player/events?token=${kasia.token}`);
      expect(((await phone.next()) as PlayerView).me.name).toBe('Kasia');

      await seatOf('Ola');

      expect(((await host.next()) as HostView).players.map((p) => p.name)).toEqual(['Kasia', 'Ola']);
      const phoneView = (await phone.next()) as PlayerView;
      expect(phoneView.me.name).toBe('Kasia');
      expect(phoneView.players.map((p) => p.name)).toEqual(['Kasia', 'Ola']);
    });

    it('keeps the lobby and the seats after a server restart', async () => {
      const seat = await seatOf('Kasia');
      await stop();
      await start();

      const view = (await (await get('/api/player/view', { 'X-Player-Token': seat.token })).json()) as PlayerView;
      expect(view.me).toMatchObject({ id: seat.playerId, name: 'Kasia' });
      const host = await openStream('/api/host/events', { Cookie: HOST_COOKIE });
      expect(((await host.next()) as HostView).players.map((p) => p.name)).toEqual(['Kasia']);
    });
  });
});
