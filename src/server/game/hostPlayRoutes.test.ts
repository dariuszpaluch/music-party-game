import type { Server } from 'http';
import type { AddressInfo } from 'net';
import path from 'path';

import type { HostView, JoinedPlayer } from '../../shared/game';
import { createApp, stopApp } from '../app';
import { KvStore } from '../core';
import { createFakeMusic } from '../music/fakeMusic';
import { createGameDocument } from './gameStore';
import { placementIsRight } from './turn';

const HOST: Record<string, string> = {};
const WINDOW_MS = 600_000;

describe('host-play routes (a turn of a Phoneless player)', () => {
  let store: KvStore;
  let app: ReturnType<typeof createApp>;
  let server: Server;
  let url: string;

  beforeEach(async () => {
    store = new KvStore(':memory:');
    app = createApp({
      store,
      rootDir: path.join(__dirname, '../..'),
      version: 'test',
      pageAssets: () => ({ js: '/x.js', css: [] }),
      music: createFakeMusic(),
      collectionsDir: path.join(__dirname, '../collections/fixtures'),
      random: () => 0,
      stealMs: WINDOW_MS,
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

  const send = (path: string, body: unknown = {}, headers: Record<string, string> = HOST) =>
    fetch(`${url}${path}`, {
      method: 'POST',
      redirect: 'manual',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  const errorOf = async (res: Response) => [res.status, ((await res.json()) as { error: string }).error];
  const state = () => createGameDocument(store).get();

  const hostView = async (): Promise<HostView> => {
    const abort = new AbortController();
    const res = await fetch(`${url}/api/host/events`, { headers: HOST, signal: abort.signal });
    const reader = res.body!.getReader();
    let text = '';

    while (!text.includes('event: view')) {
      text += new TextDecoder().decode((await reader.read()).value);
    }

    abort.abort();

    return JSON.parse(/event: view\ndata: (.*)\n\n/.exec(text)![1]) as HostView;
  };

  const turnId = async (): Promise<string> => (await hostView()).turnId ?? 'none';

  const started = async (phoneless: string[], phone: string[] = []) => {
    const joinedPlayers: JoinedPlayer[] = [];

    for (const name of phone) {
      joinedPlayers.push((await (await send('/api/join', { name }, {})).json()) as JoinedPlayer);
    }

    for (const name of phoneless) {
      await send('/api/host/players', { name });
    }

    const toSpotify = await fetch(`${url}/api/host/spotify/login`, { headers: HOST, redirect: 'manual' });
    const callback = new URL(toSpotify.headers.get('location')!);
    await fetch(`${url}${callback.pathname}${callback.search}`, { headers: HOST, redirect: 'manual' });
    await send('/api/host/music/speaker', { deviceId: 'sonos-salon' });
    await send('/api/host/collections', { picked: ['aaae0001', 'aaae0002', 'aaae0004'] });
    expect((await send('/api/host/game/start')).status).toBe(204);
    const game = await state();
    const { turn } = game.table!;
    const timeline = game.players.find(({ id }) => id === turn.playerId)!.timeline;
    const right = [0, 1].find((position) => placementIsRight(timeline, position, turn.card.year))!;
    const other = game.players.find(({ id }) => id !== turn.playerId)!;

    return { joinedPlayers, activeId: turn.playerId, card: turn.card, right, otherId: other.id };
  };

  it('plays the four steps: position, answer, steal for a player and the reveal, with an undo for each', async () => {
    const { activeId, card, right, otherId } = await started(['Babcia', 'Dziadek', 'Ciocia']);
    const id = await turnId();

    expect(await errorOf(await send('/api/host/game/host-play/confirm', { turnId: 'old', position: right }))).toEqual([
      400,
      'stale-turn',
    ]);
    expect((await send('/api/host/game/host-play/confirm', { turnId: id, position: right })).status).toBe(204);
    expect((await state()).table!.turn).toMatchObject({ step: 'placing', position: right });

    const body = { turnId: id, position: right, title: card.title, artist: card.artist };
    expect((await send('/api/host/game/host-play/answer', body)).status).toBe(204);
    expect((await state()).table!.turn.step).toBe('stealing');

    expect(
      await errorOf(await send('/api/host/game/host-play/steal/claim', { turnId: id, playerId: activeId })),
    ).toEqual([400, 'own-turn']);
    expect((await send('/api/host/game/host-play/steal/claim', { turnId: id, playerId: otherId })).status).toBe(204);
    expect((await state()).players.find((p) => p.id === otherId)!.tokens).toBe(1);
    expect(await errorOf(await send('/api/host/game/host-play/end-steal', { turnId: id }))).toEqual([
      400,
      'not-stealing',
    ]);
    expect(
      (await send('/api/host/game/host-play/steal', { turnId: id, playerId: otherId, position: 1 - right })).status,
    ).toBe(204);
    expect((await state()).table!.turn.steals).toEqual([{ playerId: otherId, position: 1 - right }]);

    expect((await send('/api/host/game/host-play/end-steal', { turnId: id })).status).toBe(204);
    const revealed = await state();
    expect(revealed.table!.turn).toMatchObject({ step: 'revealed', outcome: 'right' });
    expect(revealed.players.find((p) => p.id === activeId)!.tokens).toBe(3);

    for (const [move, step] of [
      ['reveal', 'stealing'],
      ['steal', 'stealing'],
      ['steal', 'stealing'],
      ['answer', 'placing'],
    ] as const) {
      const { undo } = await hostView();
      expect(undo?.move).toBe(move);
      expect((await send('/api/host/game/undo', { move, depth: undo?.depth })).status).toBe(204);
      expect((await state()).table!.turn.step).toBe(step);
    }

    expect((await state()).table!.turn.position).toBe(right);
  });

  it('trades 3 tokens for a card for a Phoneless player, and undoes it', async () => {
    const { activeId, card, right } = await started(['Babcia', 'Dziadek', 'Ciocia']);
    const id = await turnId();
    expect(await errorOf(await send('/api/host/game/host-play/trade', { playerId: activeId }))).toEqual([
      400,
      'no-tokens',
    ]);
    const body = { turnId: id, position: right, title: card.title, artist: card.artist };
    await send('/api/host/game/host-play/answer', body);
    await send('/api/host/game/host-play/end-steal', { turnId: id });
    expect((await state()).players.find((p) => p.id === activeId)).toMatchObject({ tokens: 3 });

    expect((await send('/api/host/game/host-play/trade', { playerId: activeId })).status).toBe(204);
    const after = (await state()).players.find((p) => p.id === activeId)!;
    expect(after.tokens).toBe(0);
    expect(after.timeline).toHaveLength(3);

    expect((await send('/api/host/game/undo', { move: 'trade', depth: 3 })).status).toBe(204);
    expect((await state()).players.find((p) => p.id === activeId)).toMatchObject({ tokens: 3 });
  });

  it('lets a phone steal on the turn of a Phoneless player', async () => {
    const { joinedPlayers, activeId, card, right } = await started(['Babcia'], ['Kasia']);
    const kasia = { 'X-Player-Key': joinedPlayers[0].playerKey };
    const id = await turnId();
    expect((await state()).players.find((p) => p.id === activeId)!.phone).toBe(false);

    await send('/api/host/game/host-play/answer', {
      turnId: id,
      position: right,
      title: card.title,
      artist: card.artist,
    });
    expect((await send('/api/player/steal/claim', {}, kasia)).status).toBe(204);
    expect((await send('/api/player/steal', { position: 1 - right }, kasia)).status).toBe(204);
    expect((await state()).table!.turn.steals).toEqual([{ playerId: joinedPlayers[0].playerId, position: 1 - right }]);
  });

  it('refuses a player with a phone', async () => {
    const { joinedPlayers, activeId } = await started([], ['Kasia', 'Ola']);
    const id = await turnId();

    expect(await errorOf(await send('/api/host/game/host-play/confirm', { turnId: id, position: 0 }))).toEqual([
      400,
      'has-phone',
    ]);
    expect(await errorOf(await send('/api/host/game/host-play/answer', { turnId: id, position: 0 }))).toEqual([
      400,
      'has-phone',
    ]);
    expect(
      await errorOf(await send('/api/host/game/host-play/trade', { playerId: joinedPlayers[0].playerId })),
    ).toEqual([400, 'has-phone']);
    expect(
      await errorOf(await send('/api/host/game/host-play/steal/claim', { turnId: id, playerId: activeId })),
    ).toEqual([400, 'has-phone']);
  });
});
