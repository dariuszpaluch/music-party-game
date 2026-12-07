import { KvStore } from '@home/core';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import path from 'path';
import type { HostView, PlayerView, Seat } from '../../shared/game';
import { createApp } from '../app';
import { createFakeMusic, type FakeMusic } from '../music/fakeMusic';
import { createGameDocument } from './gameStore';

const HOST = { Cookie: 'music-party-host=test-host-key' };
const COVER = 'https://i.scdn.co/image/test-cover';

describe('game routes (start, lock-in, next)', () => {
  let store: KvStore;
  let server: Server;
  let url: string;
  let music: FakeMusic;

  beforeEach(async () => {
    store = new KvStore(':memory:');
    music = createFakeMusic();
    const app = createApp({
      store,
      rootDir: path.join(__dirname, '../..'),
      hostKey: 'test-host-key',
      version: 'test',
      pageAssets: () => ({ js: '/x.js', css: [] }),
      music,
      decksDir: path.join(__dirname, '../decks/fixtures'),
      // Always the first choice: the deck order and the turn order are fixed
      random: () => 0,
      covers: async () => COVER,
    });
    server = await new Promise<Server>((resolve) => {
      const listening = app.listen(0, () => resolve(listening));
    });
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterEach(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    store.close();
  });

  const send = (path: string, body: unknown = {}, headers: Record<string, string> = HOST) =>
    fetch(`${url}${path}`, {
      method: 'POST',
      redirect: 'manual',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  const join = async (name: string): Promise<Seat> => (await (await send('/api/join', { name }, {})).json()) as Seat;
  const hostView = async (): Promise<HostView> => {
    // The stream sends the current view first; read it and close
    const abort = new AbortController();
    const res = await fetch(`${url}/api/host/events`, { headers: HOST, signal: abort.signal });
    const reader = res.body!.getReader();
    let text = '';
    while (!text.includes('event: view')) text += new TextDecoder().decode((await reader.read()).value);
    const match = /event: view\ndata: (.*)\n\n/.exec(text)!;
    abort.abort();
    return JSON.parse(match[1]) as HostView;
  };
  const phoneView = async (seat: Seat): Promise<PlayerView> =>
    (await (await fetch(`${url}/api/player/view`, { headers: { 'X-Player-Token': seat.token } })).json()) as PlayerView;
  const login = async (): Promise<void> => {
    const toSpotify = await fetch(`${url}/api/host/spotify/login`, { headers: HOST, redirect: 'manual' });
    const callback = new URL(toSpotify.headers.get('location')!);
    await fetch(`${url}${callback.pathname}${callback.search}`, { headers: HOST, redirect: 'manual' });
  };
  const errorOf = async (res: Response) => [res.status, ((await res.json()) as { error: string }).error];
  /** The stored turn card: what no browser may see before the reveal. */
  const secretCard = async () => (await createGameDocument(store).get()).table!.turn.card;
  /** Two players, Spotify on, Sonos Salon picked, editions 0001 + 0002 (4 cards). */
  const ready = async () => {
    const kasia = await join('Kasia');
    const ola = await join('Ola');
    await login();
    await send('/api/host/music/speaker', { deviceId: 'sonos-salon' });
    await send('/api/host/decks', { picked: ['aaae0001', 'aaae0002'] });
    return { kasia, ola };
  };

  it('refuses the start with a clear code: no players, Spotify off, no speaker, too few cards', async () => {
    expect(await errorOf(await send('/api/host/game/start'))).toEqual([400, 'no-players']);
    await join('Kasia');
    expect(await errorOf(await send('/api/host/game/start'))).toEqual([400, 'not-connected']);
    await login();
    expect(await errorOf(await send('/api/host/game/start'))).toEqual([400, 'no-speaker']);
    await send('/api/host/music/speaker', { deviceId: 'sonos-salon' });
    await join('Ola');
    await join('Tomek');
    // Edition aaae0001 alone has 3 cards: 3 starting cards and nothing to guess
    expect(await errorOf(await send('/api/host/game/start'))).toEqual([400, 'deck-empty']);
    expect((await hostView()).phase).toBe('lobby');
  });

  it('refuses the game routes to a phone', async () => {
    expect((await send('/api/host/game/start', {}, {})).status).toBe(403);
    expect((await send('/api/host/game/next', {}, {})).status).toBe(403);
  });

  it('plays one full turn: start, song at half volume, lock-in, reveal at full volume with the cover, next', async () => {
    const { kasia, ola } = await ready();

    expect((await send('/api/host/game/start')).status).toBe(204);

    const started = await hostView();
    expect(started.phase).toBe('playing');
    expect(started.table).toMatchObject({
      round: 1,
      order: [ola.playerId, kasia.playerId],
      editions: ['aaae0001', 'aaae0002'],
    });
    expect(started.table!.turn).toEqual({ playerId: ola.playerId, step: 'guessing', gap: null, reveal: null });
    expect(started.players.map(({ timeline }) => timeline.length)).toEqual([1, 1]);
    const secret = await secretCard();
    expect(music.calls).toEqual([
      { action: 'setVolume', deviceId: 'sonos-salon', percent: 25 },
      { action: 'play', deviceId: 'sonos-salon', trackUri: `spotify:track:${secret.trackId}` },
    ]);
    // Nothing of the song in any answer before the reveal
    for (const view of [started, await phoneView(kasia), await phoneView(ola)]) {
      const json = JSON.stringify(view);
      [secret.trackId, secret.title, secret.artist, `"year":${secret.year}`].forEach((part) =>
        expect(json).not.toContain(part),
      );
    }

    expect(await errorOf(await send('/api/player/lock-in', { gap: 0 }, { 'X-Player-Token': kasia.token }))).toEqual([
      400,
      'not-your-turn',
    ]);
    expect(await errorOf(await send('/api/host/game/next'))).toEqual([400, 'not-revealed']);
    expect((await send('/api/player/lock-in', { gap: 0 }, { 'X-Player-Token': ola.token })).status).toBe(204);

    const revealed = await phoneView(kasia);
    expect(revealed.table!.turn).toMatchObject({ step: 'revealed', gap: 0 });
    expect(revealed.table!.turn.reveal).toEqual({
      card: { title: secret.title, artist: secret.artist, year: secret.year },
      cover: COVER,
      outcome: 'right',
    });
    expect(revealed.players.find(({ id }) => id === ola.playerId)!.timeline).toHaveLength(2);
    expect(music.calls.slice(2)).toEqual([{ action: 'setVolume', deviceId: 'sonos-salon', percent: 50 }]);

    expect((await send('/api/host/game/next')).status).toBe(204);
    const second = await hostView();
    expect(second.table!.turn).toEqual({ playerId: kasia.playerId, step: 'guessing', gap: null, reveal: null });
    expect(music.calls.at(-1)).toMatchObject({ action: 'play' });
  });

  it('refuses a join after the start and keeps the turn order as it was', async () => {
    const { kasia, ola } = await ready();
    await send('/api/host/game/start');

    expect(await errorOf(await send('/api/join', { name: 'Late' }, {}))).toEqual([400, 'already-started']);
    expect((await hostView()).table!.order).toEqual([ola.playerId, kasia.playerId]);
    expect((await hostView()).players).toHaveLength(2);
  });

  it('plays the reveal again, not the song, on retry after the reveal', async () => {
    const { ola } = await ready();
    await send('/api/host/game/start');
    await send('/api/player/lock-in', { gap: 0 }, { 'X-Player-Token': ola.token });
    const before = music.calls.length;

    expect((await send('/api/host/game/retry')).status).toBe(204);

    expect(music.calls.slice(before)).toEqual([{ action: 'setVolume', deviceId: 'sonos-salon', percent: 50 }]);
    expect((await phoneView(ola)).table!.turn.reveal!.cover).toBe(COVER);
  });

  it('refuses a bad gap and a phone without a seat', async () => {
    const { ola } = await ready();
    await send('/api/host/game/start');

    expect(await errorOf(await send('/api/player/lock-in', { gap: 5 }, { 'X-Player-Token': ola.token }))).toEqual([
      400,
      'bad-gap',
    ]);
    expect((await send('/api/player/lock-in', { gap: 'x' }, { 'X-Player-Token': ola.token })).status).toBe(400);
    expect((await send('/api/player/lock-in', { gap: 0 }, { 'X-Player-Token': 'nope' })).status).toBe(404);
  });

  it('starts the game even when the speaker fails, shows the problem and plays on retry', async () => {
    await ready();
    await send('/api/host/music/speaker', { deviceId: 'sonos-lazienka' });

    expect((await send('/api/host/game/start')).status).toBe(204);
    expect((await hostView()).problem).toBe('speaker-offline');
    expect(music.calls).toEqual([]);

    await send('/api/host/music/speaker', { deviceId: 'sonos-kuchnia' });
    expect((await send('/api/host/game/retry')).status).toBe(204);
    expect((await hostView()).problem).toBeNull();
    expect(music.calls.at(-1)).toMatchObject({ action: 'play', deviceId: 'sonos-kuchnia' });
  });
});
