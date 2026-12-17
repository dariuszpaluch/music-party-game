import type { Server } from 'http';
import type { AddressInfo } from 'net';
import path from 'path';

import type { Seat } from '../shared/game';
import { actionLine } from './actionLog';
import { createApp, stopApp } from './app';
import { KvStore } from './core';

describe('actionLine', () => {
  it('names who did what, with the payload and the answer', () => {
    expect(
      actionLine({ who: 'Ola', method: 'POST', action: 'player/pick', body: { gap: 2 }, status: 204, ms: 3 }),
    ).toBe('Ola POST player/pick {"gap":2} -> 204 3ms');
    expect(
      actionLine({
        who: 'Ola',
        method: 'POST',
        action: 'player/lock-in',
        body: { gap: 1, title: 'Wonderwall', artist: 'Oasis', mode: 'type' },
        status: 400,
        error: 'time-over',
        ms: 2,
      }),
    ).toBe(
      'Ola POST player/lock-in {"gap":1,"title":"Wonderwall","artist":"Oasis","mode":"type"} -> 400 time-over 2ms',
    );
  });

  it('leaves out an empty body', () => {
    expect(actionLine({ who: 'host', method: 'POST', action: 'host/game/next', body: {}, status: 204, ms: 1 })).toBe(
      'host POST host/game/next -> 204 1ms',
    );
    expect(
      actionLine({ who: 'host', method: 'DELETE', action: 'host/players/p1', body: undefined, status: 204, ms: 1 }),
    ).toBe('host DELETE host/players/p1 -> 204 1ms');
  });

  it('logs only the keys of a song edit: its text may come from Spotify, which a deck must not keep', () => {
    expect(
      actionLine({
        who: 'host',
        method: 'PUT',
        action: 'host/songs/L01',
        body: { title: 'Wonderwall', artist: 'Oasis', year: 1995 },
        status: 204,
        ms: 1,
      }),
    ).toBe('host PUT host/songs/L01 {"keys":["title","artist","year"]} -> 204 1ms');
  });

  it('never writes a seat token, a host key, a secret or a login code, also deep in the body', () => {
    const line = actionLine({
      who: 'guest',
      method: 'POST',
      action: 'join',
      body: { name: 'Ola', token: 'seat-1', nested: { clientSecret: 's', code: 'c', key: 'k', playerToken: 't' } },
      status: 200,
      ms: 1,
    });
    expect(line).toBe('guest POST join {"name":"Ola","nested":{}} -> 200 1ms');
  });
});

describe('request log of the app', () => {
  let store: KvStore;
  let app: ReturnType<typeof createApp>;
  let server: Server;
  let url: string;
  let lines: string[];

  beforeEach(async () => {
    store = new KvStore(':memory:');
    lines = [];
    app = createApp({
      store,
      rootDir: path.join(__dirname, '..'),
      version: 'test',
      pageAssets: () => ({ js: '/x.js', css: [] }),
      decksDir: path.join(__dirname, 'decks/fixtures'),
      log: (line) => lines.push(line),
    });
    server = await new Promise<Server>((resolve) => {
      const listening = app.listen(0, () => resolve(listening));
    });
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterEach(async () => {
    stopApp(app);
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    store.close();
  });

  const post = (to: string, body: unknown, headers: Record<string, string> = {}) =>
    fetch(`${url}${to}`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  /** The log line of an action, once the app has written it (it reads the player's name after the answer). */
  const lineOf = async (action: string): Promise<string> => {
    for (let tries = 0; tries < 50; tries += 1) {
      const line = lines.find((entry) => entry.includes(` POST ${action} `));

      if (line) {
        return line;
      }

      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    throw new Error(`no line for ${action}: ${lines.join('\n')}`);
  };

  it('logs the player, the host and a refusal, and never the seat token', async () => {
    const seat = (await (await post('/api/join', { name: 'Ola' })).json()) as Seat;
    await post('/api/player/select', { gap: 0 }, { 'X-Player-Token': seat.token });
    await post('/api/host/game/next', {});

    expect(await lineOf('join')).toMatch(/^guest POST join \{"name":"Ola"\} -> 200 \d+ms$/);
    expect(await lineOf('player/select')).toMatch(/^Ola POST player\/select \{"gap":0\} -> 400 not-playing \d+ms$/);
    expect(await lineOf('host/game/next')).toMatch(/^host POST host\/game\/next -> 400 not-playing \d+ms$/);
    expect(lines.join('\n')).not.toContain(seat.token);
  });
});
