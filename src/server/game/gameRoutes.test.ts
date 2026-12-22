import type { Server } from 'http';
import type { AddressInfo } from 'net';
import path from 'path';

import type { TvView, PlayerView, JoinedPlayer } from '../../shared/game';
import { createApp, stopApp } from '../app';
import { KvStore } from '../core';
import { createFakeMusic, type FakeMusic } from '../music/fakeMusic';
import { createGameDocument } from './gameStore';

const HOST: Record<string, string> = {};
const COVER = 'https://i.scdn.co/image/test-cover';

describe('game routes (start, Answer, next)', () => {
  let store: KvStore;
  let app: ReturnType<typeof createApp>;
  let server: Server;
  let url: string;
  let music: FakeMusic;
  let skewMs = 0;

  beforeEach(async () => {
    store = new KvStore(':memory:');
    skewMs = 0;
    music = createFakeMusic();
    app = createApp({
      store,
      rootDir: path.join(__dirname, '../..'),
      version: 'test',
      pageAssets: () => ({ js: '/x.js', css: [] }),
      music,
      collectionsDir: path.join(__dirname, '../collections/fixtures'),
      random: () => 0,
      stealMs: 0,
      covers: async () => COVER,
      now: () => new Date(Date.now() + skewMs),
    });
    server = await new Promise<Server>((resolve) => {
      const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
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
  const songId = async (): Promise<string> => (await tvView()).turnId ?? 'none';
  const turnId = async (): Promise<string> => (await tvView()).table!.turn.reveal?.turnId ?? 'none';
  const join = async (name: string): Promise<JoinedPlayer> =>
    (await (await send('/api/join', { name }, {})).json()) as JoinedPlayer;

  const tvView = async (): Promise<TvView> => {
    const abort = new AbortController();
    const res = await fetch(`${url}/api/host/events`, { headers: HOST, signal: abort.signal });
    const reader = res.body!.getReader();
    let text = '';

    while (!text.includes('event: view')) {
      text += new TextDecoder().decode((await reader.read()).value);
    }

    const match = /event: view\ndata: (.*)\n\n/.exec(text)!;
    abort.abort();

    return JSON.parse(match[1]) as TvView;
  };

  const phoneView = async (joinedPlayer: JoinedPlayer): Promise<PlayerView> =>
    (await (
      await fetch(`${url}/api/player/view`, { headers: { 'X-Player-Key': joinedPlayer.playerKey } })
    ).json()) as PlayerView;

  const login = async (): Promise<void> => {
    const toSpotify = await fetch(`${url}/api/host/spotify/login`, { headers: HOST, redirect: 'manual' });
    const callback = new URL(toSpotify.headers.get('location')!);
    await fetch(`${url}${callback.pathname}${callback.search}`, { headers: HOST, redirect: 'manual' });
  };

  const errorOf = async (res: Response) => [res.status, ((await res.json()) as { error: string }).error];
  const errorOrOk = async (res: Response) => (res.status === 204 ? 204 : errorOf(res));
  const secretCard = async () => (await createGameDocument(store).get()).table!.turn.card;

  const ready = async () => {
    const kasia = await join('Kasia');
    const ola = await join('Ola');
    await login();
    await send('/api/host/music/speaker', { deviceId: 'sonos-salon' });
    await send('/api/host/collections', { picked: ['fx-oldies', 'fx-mixed'] });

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
    expect(await errorOf(await send('/api/host/game/start'))).toEqual([400, 'deck-empty']);
    expect((await tvView()).phase).toBe('lobby');
  });

  it('answers a refused Move with 400 and its refusal code, and saves nothing', async () => {
    const { kasia, ola } = await ready();
    await send('/api/host/game/start');
    const before = await createGameDocument(store).get();
    const other = before.table!.turn.playerId === kasia.playerId ? ola : kasia;

    const res = await send('/api/player/confirm', { position: 0 }, { 'X-Player-Key': other.playerKey });

    expect(await errorOf(res)).toEqual([400, 'not-your-turn']);
    expect(await createGameDocument(store).get()).toEqual(before);
  });

  it('refuses a second start click while the first one still loads its cards', async () => {
    await ready();

    const statuses = await Promise.all([send('/api/host/game/start'), send('/api/host/game/start')]);

    expect(await Promise.all(statuses.map(errorOrOk))).toEqual([204, [400, 'already-started']]);
  });

  it('plays one full turn: start, Answer, reveal with the cover, next', async () => {
    const { kasia, ola } = await ready();

    expect((await send('/api/host/game/start')).status).toBe(204);

    const started = await tvView();
    expect(started.phase).toBe('playing');
    expect(started.table).toMatchObject({
      round: 1,
      order: [ola.playerId, kasia.playerId],
      collections: ['Oldies', 'Mixed'],
    });
    expect(started.table!.turn).toEqual({
      playerId: ola.playerId,
      cardKey: expect.any(String),
      step: 'placing',
      position: null,
      confirmedSelection: null,
      selection: null,
      steal: null,
      clock: { name: 'selection', remainingMs: expect.any(Number), frozen: false, durationMs: 60_000 },
      ask: null,
      reveal: null,
    });
    expect(started.players.map(({ timeline }) => timeline.length)).toEqual([1, 1]);
    const secret = await secretCard();

    for (const view of [started, await phoneView(kasia), await phoneView(ola)]) {
      const json = JSON.stringify(view);
      [secret.spotifyId, secret.title, secret.artist, `"year":${secret.year}`].forEach((part) =>
        expect(json).not.toContain(part),
      );
    }

    expect(
      await errorOf(await send('/api/player/answer', { position: 0 }, { 'X-Player-Key': kasia.playerKey })),
    ).toEqual([400, 'not-your-turn']);
    expect(await errorOf(await send('/api/host/game/next'))).toEqual([400, 'not-revealed']);
    expect((await send('/api/player/answer', { position: 0 }, { 'X-Player-Key': ola.playerKey })).status).toBe(204);

    const revealed = await phoneView(kasia);
    expect(revealed.table!.turn).toMatchObject({ step: 'revealed', position: 0 });
    expect(revealed.table!.turn.reveal).toEqual({
      turnId: expect.any(String),
      card: { title: secret.title, artist: secret.artist, year: secret.year },
      cover: COVER,
      outcome: 'right',
      answer: { title: '', artist: '', mode: 'type', verdict: 'pending', tokenGranted: false },
      steals: [],
      stolenBy: null,
    });
    expect(revealed.players.find(({ id }) => id === ola.playerId)!.timeline).toHaveLength(2);

    expect((await send('/api/host/game/next')).status).toBe(204);
    const second = await tvView();
    expect(second.table!.turn).toEqual({
      playerId: kasia.playerId,
      cardKey: expect.any(String),
      step: 'placing',
      position: null,
      confirmedSelection: null,
      selection: null,
      steal: null,
      clock: { name: 'selection', remainingMs: expect.any(Number), frozen: false, durationMs: 60_000 },
      ask: null,
      reveal: null,
    });
  });

  it('plays the reveal again, not the song, on retry after the reveal', async () => {
    const { ola } = await ready();
    await send('/api/host/game/start');
    await send('/api/player/answer', { position: 0 }, { 'X-Player-Key': ola.playerKey });
    const before = music.calls.length;

    expect((await send('/api/host/game/retry')).status).toBe(204);

    expect(music.calls.slice(before)).toEqual([{ action: 'setVolume', deviceId: 'sonos-salon', percent: 50 }]);
    expect((await phoneView(ola)).table!.turn.reveal!.cover).toBe(COVER);
  });

  it('refuses a bad position and a phone without a Player key', async () => {
    const { ola } = await ready();
    await send('/api/host/game/start');

    expect(await errorOf(await send('/api/player/answer', { position: 5 }, { 'X-Player-Key': ola.playerKey }))).toEqual(
      [400, 'bad-position'],
    );
    expect((await send('/api/player/answer', { position: 'x' }, { 'X-Player-Key': ola.playerKey })).status).toBe(400);
    expect((await send('/api/player/answer', { position: 0 }, { 'X-Player-Key': 'nope' })).status).toBe(404);
  });

  it('starts the game even when the speaker fails, shows the problem and plays on retry', async () => {
    await ready();
    await send('/api/host/music/speaker', { deviceId: 'sonos-lazienka' });

    expect((await send('/api/host/game/start')).status).toBe(204);
    expect((await tvView()).problem).toBe('speaker-offline');

    await send('/api/host/music/speaker', { deviceId: 'sonos-kuchnia' });
    expect((await send('/api/host/game/retry')).status).toBe(204);
    expect((await tvView()).problem).toBeNull();
    expect(music.calls.at(-1)).toMatchObject({ action: 'play', deviceId: 'sonos-kuchnia' });
  });

  describe('the typed answer and the tokens', () => {
    const tokensOf = (view: TvView, id: string) => view.players.find((p) => p.id === id)!.tokens;

    it('gives a token at once for a loose match, with no verdict for the host to give', async () => {
      const { ola } = await ready();
      await send('/api/host/game/start');
      const secret = await secretCard();
      const answered = await send(
        '/api/player/answer',
        { position: 1, title: ` ${secret.title.toUpperCase()} `, artist: secret.artist.toLowerCase() },
        { 'X-Player-Key': ola.playerKey },
      );
      expect(answered.status).toBe(204);

      const revealed = await tvView();
      expect(revealed.table!.turn.reveal!.answer).toEqual({
        title: secret.title.toUpperCase(),
        artist: secret.artist.toLowerCase(),
        mode: 'type',
        verdict: 'given',
        tokenGranted: true,
      });
      expect(tokensOf(revealed, ola.playerId)).toBe(3);
      expect(await errorOf(await send('/api/host/game/verdict', { accepted: false, turnId: await turnId() }))).toEqual([
        400,
        'verdict-decided',
      ]);
      expect(tokensOf(await tvView(), ola.playerId)).toBe(3);
    });

    it('waits for the host after a spoken, a wrong and an empty answer, then "+1 żeton" or "Nie" decides', async () => {
      const { ola } = await ready();
      await send('/api/host/game/start');
      const open = { title: '', artist: '', mode: 'voice', verdict: 'pending', tokenGranted: false };

      await send(
        '/api/player/answer',
        { position: 1, title: 'ignored', mode: 'voice' },
        { 'X-Player-Key': ola.playerKey },
      );
      expect((await tvView()).table!.turn.reveal!.answer).toEqual(open);
      expect(tokensOf(await tvView(), ola.playerId)).toBe(2);

      expect((await send('/api/host/game/verdict', { accepted: true, turnId: await turnId() })).status).toBe(204);
      expect((await tvView()).table!.turn.reveal!.answer).toMatchObject({ verdict: 'given', tokenGranted: true });
      expect(tokensOf(await tvView(), ola.playerId)).toBe(3);

      const { undo } = await tvView();
      expect(undo).toMatchObject({ move: 'verdict' });
      expect((await send('/api/host/game/undo', { move: 'verdict', depth: undo!.depth })).status).toBe(204);
      expect((await tvView()).table!.turn.reveal!.answer).toEqual(open);
      expect(tokensOf(await tvView(), ola.playerId)).toBe(2);

      expect((await send('/api/host/game/verdict', { accepted: false, turnId: await turnId() })).status).toBe(204);
      expect((await tvView()).table!.turn.reveal!.answer).toMatchObject({ verdict: 'none', tokenGranted: false });
      expect(tokensOf(await tvView(), ola.playerId)).toBe(2);
    });

    it('auto-advance: no countdown while the verdict is open, one after it; "stop" removes it for this reveal', async () => {
      const { ola } = await ready();
      await send('/api/host/game/start');
      await send('/api/player/answer', { position: 1, title: '', mode: 'voice' }, { 'X-Player-Key': ola.playerKey });
      expect((await tvView()).table!.turn.clock).toBeNull();

      await send('/api/host/game/verdict', { accepted: false, turnId: await turnId() });
      expect((await tvView()).table!.turn.clock).toMatchObject({
        name: 'autoAdvance',
        frozen: false,
        durationMs: 20_000,
      });

      expect((await send('/api/host/game/stop-auto-advance', { turnId: 'old-turn' })).status).toBe(204);
      expect((await tvView()).table!.turn.clock).toMatchObject({ name: 'autoAdvance' });
      expect((await send('/api/host/game/stop-auto-advance', { turnId: await turnId() })).status).toBe(204);
      expect((await tvView()).table!.turn.clock).toBeNull();
      expect((await send('/api/host/game/next')).status).toBe(204);
      expect((await tvView()).table!.turn.clock).toMatchObject({ name: 'selection' });
    });

    it('"next" with the id of a turn that is over is a no-op success: a lost race does not skip a player', async () => {
      const { ola } = await ready();
      await send('/api/host/game/start');
      await send('/api/player/answer', { position: 1, title: '', mode: 'voice' }, { 'X-Player-Key': ola.playerKey });
      const revealedId = await turnId();

      expect((await send('/api/host/game/next', { turnId: revealedId })).status).toBe(204);
      const after = await tvView();
      expect(after.table!.turn.step).toBe('placing');

      expect((await send('/api/host/game/next', { turnId: revealedId })).status).toBe(204);
      const same = (await tvView()).table!;
      expect([same.turn.playerId, same.turn.step, same.round]).toEqual([
        after.table!.turn.playerId,
        'placing',
        after.table!.round,
      ]);
    });

    it('keeps the typed answer out of the views before the reveal', async () => {
      const { kasia, ola } = await ready();
      await send('/api/host/game/start');
      await send(
        '/api/player/answer',
        { position: 9, title: 'Typed Secret', artist: 'Typed Artist' },
        { 'X-Player-Key': ola.playerKey },
      );

      for (const view of [await tvView(), await phoneView(kasia), await phoneView(ola)]) {
        expect(JSON.stringify(view)).not.toContain('Typed');
      }
    });

    it('refuses a verdict before the reveal', async () => {
      await ready();
      await send('/api/host/game/start');
      expect(await errorOf(await send('/api/host/game/verdict', { accepted: true, turnId: await turnId() }))).toEqual([
        400,
        'not-revealed',
      ]);
      expect((await send('/api/host/game/verdict', { accepted: 'yes', turnId: await turnId() })).status).toBe(400);
    });

    it('refuses a typed answer that is too long', async () => {
      const { ola } = await ready();
      await send('/api/host/game/start');

      const res = await send(
        '/api/player/answer',
        { position: 0, title: 'x'.repeat(81) },
        { 'X-Player-Key': ola.playerKey },
      );

      expect(res.status).toBe(400);
      expect((await tvView()).table!.turn.step).toBe('placing');
    });
  });
  describe('host turn controls', () => {
    const SALON = { deviceId: 'sonos-salon' };
    const removePlayer = (id: string) => fetch(`${url}/api/host/players/${id}`, { method: 'DELETE', headers: HOST });
    const answerAs = (joinedPlayer: JoinedPlayer, body: object = { position: 0 }) =>
      send('/api/player/answer', body, { 'X-Player-Key': joinedPlayer.playerKey });

    it('refuses a phone Answer and "Next" during a pause, until the host resumes', async () => {
      const { ola } = await ready();
      await send('/api/host/game/start');

      expect((await send('/api/host/game/pause')).status).toBe(204);

      expect((await tvView()).table!.paused).toBe(true);
      expect(await errorOf(await answerAs(ola))).toEqual([400, 'paused']);
      expect(await errorOf(await send('/api/host/game/next'))).toEqual([400, 'paused']);
      expect((await tvView()).table!.turn.position).toBeNull();

      expect((await send('/api/host/game/resume')).status).toBe(204);

      expect((await answerAs(ola)).status).toBe(204);
    });

    it('shows a pause that the speaker refuses as a music problem, not as an error answer', async () => {
      await ready();
      await send('/api/host/game/start');
      await send('/api/host/music/speaker', { deviceId: 'sonos-lazienka' });

      expect((await send('/api/host/game/pause')).status).toBe(204);

      const view = await tvView();
      expect(view.table!.paused).toBe(true);
      expect(view.problem).toBe('speaker-offline');
    });

    it('refuses an Answer and a Confirmed selection after the Selection deadline, when the ClockTimer fires too late', async () => {
      const { ola } = await ready();
      await send('/api/host/game/start');
      skewMs = 61_000;

      expect(
        await errorOf(await send('/api/player/confirm', { position: 0 }, { 'X-Player-Key': ola.playerKey })),
      ).toEqual([400, 'time-over']);
      expect(
        await errorOf(await send('/api/player/answer', { position: 0 }, { 'X-Player-Key': ola.playerKey })),
      ).toEqual([400, 'time-over']);
      expect((await tvView()).table!.turn).toMatchObject({ step: 'placing', position: null });
    });

    it('runs the Selection clock: frozen while paused, full again after an undo; "Zakończ turę" is gone', async () => {
      const { ola } = await ready();
      await send('/api/host/game/start');
      const clock = async () => (await tvView()).table!.turn.clock!;

      expect((await clock()).remainingMs).toBeGreaterThan(55_000);
      await send('/api/host/game/pause');
      const frozen = await clock();
      expect(frozen.frozen).toBe(true);
      expect((await clock()).remainingMs).toBe(frozen.remainingMs);
      await send('/api/host/game/resume');

      await answerAs(ola);
      expect((await tvView()).table!.turn.clock).toBeNull();
      expect((await send('/api/host/game/undo', { move: 'answer', depth: 1 })).status).toBe(204);
      expect(await clock()).toMatchObject({ frozen: false, durationMs: 60_000 });
      expect((await clock()).remainingMs).toBeGreaterThan(55_000);

      expect((await send('/api/host/game/end-turn')).status).toBe(404);
    });

    it('adds a Phoneless player in the lobby and during the game, under the phone name rules', async () => {
      await join('Kasia');
      expect((await send('/api/host/players', { name: 'Babcia' })).status).toBe(204);
      expect(await errorOf(await send('/api/host/players', { name: 'BABCIA' }))).toEqual([400, 'name-taken']);

      const view = await tvView();
      expect(view.players.map(({ name, phone }) => [name, phone])).toEqual([
        ['Kasia', true],
        ['Babcia', false],
      ]);
    });

    it('lets a phone join during the game: card and 2 tokens now, a place in the order next round', async () => {
      const { kasia, ola } = await ready();
      await send('/api/host/game/start');

      const tomek = await join('Tomek');

      const view = await phoneView(tomek);
      expect(view.me).toMatchObject({ name: 'Tomek', tokens: 2 });
      expect(view.me.timeline).toHaveLength(1);
      expect(view.table).toMatchObject({ order: [ola.playerId, kasia.playerId], turnSkip: [tomek.playerId] });
      expect(await errorOf(await answerAs(tomek))).toEqual([400, 'not-your-turn']);
      expect((await tvView()).players).toHaveLength(3);
    });

    it('refuses a join in a running game when the deck has no card left', async () => {
      await ready();
      await send('/api/host/game/start');
      await join('Tomek');

      expect(await errorOf(await send('/api/join', { name: 'Zofia' }, {}))).toEqual([400, 'no-cards']);
    });

    it('tells the phone of a removed player and keeps the others going', async () => {
      const { kasia, ola } = await ready();
      await send('/api/host/game/start');

      expect((await removePlayer(kasia.playerId)).status).toBe(204);

      const view = await tvView();
      expect(view.players.map(({ id }) => id)).toEqual([ola.playerId]);
      expect(view.table!.order).toEqual([ola.playerId]);
      expect(await phoneView(kasia)).toEqual({ removed: true });
      expect(await errorOf(await answerAs(kasia))).toEqual([404, 'no-player-key']);
      expect((await removePlayer('nope')).status).toBe(400);
    });

    it('gives the next player a new card at once when the active player is removed', async () => {
      const { kasia, ola } = await ready();
      await send('/api/host/game/start');
      const before = await secretCard();

      expect((await removePlayer(ola.playerId)).status).toBe(204);

      const view = await tvView();
      expect(view.table!.turn).toMatchObject({ playerId: kasia.playerId, step: 'placing' });
      expect((await secretCard()).spotifyId).not.toBe(before.spotifyId);
    });

    it('sends resume to the speaker on a resume of a running game, e.g. after a pause in the Spotify app', async () => {
      await ready();
      await send('/api/host/game/start');
      const calls = music.calls.length;

      expect((await send('/api/host/game/resume')).status).toBe(204);

      expect(music.calls.slice(calls)).toEqual([{ action: 'resume', ...SALON }]);
    });

    it('refuses a retry during a pause and keeps the speaker silent', async () => {
      await ready();
      await send('/api/host/game/start');
      await send('/api/host/game/pause');
      const calls = music.calls.length;

      expect(await errorOf(await send('/api/host/game/retry'))).toEqual([400, 'paused']);

      expect(music.calls).toHaveLength(calls);
    });

    it('plays the song again from the start on "Zagraj od nowa", also with no problem shown', async () => {
      await ready();
      await send('/api/host/game/start');
      const calls = music.calls.length;

      expect((await send('/api/host/game/replay-song')).status).toBe(204);

      const trackUri = `spotify:track:${(await secretCard()).spotifyId}`;
      expect(music.calls.slice(calls)).toEqual([
        { action: 'setVolume', ...SALON, percent: 25 },
        { action: 'play', ...SALON, trackUri, positionMs: 30_000 },
      ]);
    });

    it('shows the position the active phone points at on the TV, and refuses it from another phone', async () => {
      const { kasia, ola } = await ready();
      await send('/api/host/game/start');
      const active = (await tvView()).table!.turn.playerId === kasia.playerId ? kasia : ola;
      const other = active === kasia ? ola : kasia;
      const confirm = (joinedPlayer: JoinedPlayer, position: number) =>
        send('/api/player/confirm', { position }, { 'X-Player-Key': joinedPlayer.playerKey });

      expect((await confirm(active, 1)).status).toBe(204);
      expect((await tvView()).table!.turn).toMatchObject({
        position: null,
        confirmedSelection: 1,
        ask: 'open',
        clock: { name: 'ask' },
      });
      expect((await confirm(active, 0)).status).toBe(204);
      expect((await tvView()).table!.turn).toMatchObject({ confirmedSelection: 0, clock: { name: 'ask' } });
      expect(await errorOf(await confirm(other, 0))).toEqual([400, 'not-your-turn']);
      expect(await errorOf(await confirm(active, 5))).toEqual([400, 'bad-position']);

      await answerAs(active, { position: 0 });
      expect((await tvView()).table!.turn.confirmedSelection).toBeNull();
    });

    it('keeps a Selection off the TV: only the own phone gets it, and it starts no Answer step', async () => {
      const { kasia, ola } = await ready();
      await send('/api/host/game/start');
      const active = (await tvView()).table!.turn.playerId === kasia.playerId ? kasia : ola;
      const other = active === kasia ? ola : kasia;
      const select = (joinedPlayer: JoinedPlayer, position: number) =>
        send('/api/player/select', { position }, { 'X-Player-Key': joinedPlayer.playerKey });

      expect((await select(active, 1)).status).toBe(204);
      expect((await tvView()).table!.turn).toMatchObject({
        position: null,
        confirmedSelection: null,
        clock: { name: 'selection' },
      });
      expect((await phoneView(active)).selection).toBe(1);
      expect((await phoneView(other)).selection).toBeNull();
      expect(await errorOf(await select(other, 0))).toEqual([400, 'not-your-turn']);
      expect(await errorOf(await select(active, 5))).toEqual([400, 'bad-position']);

      await send('/api/player/confirm', { position: 1 }, { 'X-Player-Key': active.playerKey });
      expect((await tvView()).table!.turn).toMatchObject({ confirmedSelection: 1, clock: { name: 'ask' } });
    });

    it('answers "Znasz tytuł i wykonawcę?": TAK starts the Answer step, NIE reveals with no answer, both undoable', async () => {
      const { kasia, ola } = await ready();
      await send('/api/host/game/start');
      const active = (await tvView()).table!.turn.playerId === kasia.playerId ? kasia : ola;
      const other = active === kasia ? ola : kasia;
      const ask = (joinedPlayer: JoinedPlayer, knows: unknown) =>
        send('/api/player/ask', { knows }, { 'X-Player-Key': joinedPlayer.playerKey });

      expect(await errorOf(await ask(active, true))).toEqual([400, 'not-your-turn']);
      await send('/api/player/confirm', { position: 1 }, { 'X-Player-Key': active.playerKey });
      expect(await errorOf(await ask(other, true))).toEqual([400, 'not-your-turn']);
      expect((await ask(active, 'tak')).status).toBe(400);

      expect((await ask(active, true)).status).toBe(204);
      expect((await tvView()).table!.turn).toMatchObject({ ask: 'yes', clock: { name: 'answerStep' } });
      expect((await tvView()).undo).toMatchObject({ move: 'ask-yes' });
      await send('/api/host/game/undo', { move: 'ask-yes', depth: 1 });
      expect((await tvView()).table!.turn).toMatchObject({ ask: 'open', clock: { name: 'ask' } });

      expect((await ask(active, false)).status).toBe(204);
      expect((await tvView()).table!.turn).toMatchObject({
        step: 'revealed',
        ask: 'no',
        reveal: { answer: { title: '', verdict: 'none' } },
      });
      expect((await tvView()).undo).toMatchObject({ move: 'ask-no' });
    });

    it('refuses "Zagraj od nowa" during a pause', async () => {
      await ready();
      await send('/api/host/game/start');
      await send('/api/host/game/pause');

      expect(await errorOf(await send('/api/host/game/replay-song'))).toEqual([400, 'paused']);
    });

    it('sets only the Quiet volume on the speaker before the reveal, and the Reveal volume after it', async () => {
      const { kasia, ola } = await ready();
      await send('/api/host/game/start');
      const calls = music.calls.length;

      await send('/api/host/music/reveal-volume', { percent: 80 });
      expect(music.calls).toHaveLength(calls);
      await send('/api/host/music/quiet-volume', { percent: 30 });
      expect(music.calls.at(-1)).toEqual({ action: 'setVolume', ...SALON, percent: 30 });

      await answerAs((await tvView()).table!.turn.playerId === kasia.playerId ? kasia : ola);
      const revealed = music.calls.length;
      await send('/api/host/music/quiet-volume', { percent: 10 });
      expect(music.calls).toHaveLength(revealed);
    });

    it('ends a running game: the lobby comes back with the same players', async () => {
      await ready();
      await send('/api/host/game/start');

      expect((await send('/api/host/game/end-game')).status).toBe(204);

      const lobby = await tvView();
      expect(lobby).toMatchObject({ phase: 'lobby', table: null });
      expect(lobby.players.map(({ name }) => name)).toEqual(['Kasia', 'Ola']);
    });

    it('lets a removed phone join again as a new player', async () => {
      const { kasia } = await ready();
      await send('/api/host/game/start');
      await removePlayer(kasia.playerId);

      const again = await join('Kasia');

      expect(again.playerId).not.toBe(kasia.playerId);
      expect((await phoneView(again)).me.name).toBe('Kasia');
    });
  });
  describe('skip and trade', () => {
    const as = (joinedPlayer: JoinedPlayer) => ({ 'X-Player-Key': joinedPlayer.playerKey });
    const tokensOf = (view: TvView, id: string) => view.players.find((p) => p.id === id)!.tokens;
    const bigDeck = () => send('/api/host/collections', { picked: ['fx-oldies', 'fx-mixed', 'fx-sunny'] });

    const earnToken = async (joinedPlayer: JoinedPlayer) => {
      const { title, artist } = await secretCard();
      await send('/api/player/answer', { position: 0, title, artist }, as(joinedPlayer));
    };

    it('skips my song for 1 token: a new card comes, and nothing leaks', async () => {
      const { kasia, ola } = await ready();
      await bigDeck();
      await send('/api/host/game/start');
      const first = await secretCard();

      expect((await send('/api/player/skip', {}, as(ola))).status).toBe(204);

      const view = await tvView();
      expect(tokensOf(view, ola.playerId)).toBe(1);
      expect(view.table!.turn).toEqual({
        playerId: ola.playerId,
        cardKey: expect.any(String),
        step: 'placing',
        position: null,
        confirmedSelection: null,
        selection: null,
        steal: null,
        clock: { name: 'selection', remainingMs: expect.any(Number), frozen: false, durationMs: 60_000 },
        ask: null,
        reveal: null,
      });
      const second = await secretCard();
      expect(second.spotifyId).not.toBe(first.spotifyId);
      const seen = [view, await phoneView(kasia), await phoneView(ola)].map((each) => JSON.stringify(each));
      seen.forEach((json) =>
        [second.spotifyId, second.title, second.artist].forEach((part) => expect(json).not.toContain(part)),
      );
    });

    it('refuses a skip from a phone that is not on turn, with no tokens, after the reveal, or while paused', async () => {
      const { kasia, ola } = await ready();
      await bigDeck();
      await send('/api/host/game/start');
      expect(await errorOf(await send('/api/player/skip', {}, as(kasia)))).toEqual([400, 'not-your-turn']);
      await send('/api/host/game/pause');
      expect(await errorOf(await send('/api/player/skip', {}, as(ola)))).toEqual([400, 'paused']);
      await send('/api/host/game/resume');
      await send('/api/player/skip', {}, as(ola));
      await send('/api/player/skip', {}, as(ola));
      expect(await errorOf(await send('/api/player/skip', {}, as(ola)))).toEqual([400, 'no-tokens']);
      expect((await send('/api/player/skip', {}, { 'X-Player-Key': 'nope' })).status).toBe(404);
      expect(tokensOf(await tvView(), ola.playerId)).toBe(0);
    });

    describe('repeating the turn and seeking', () => {
      it('"Powtórz turę" gives the player a new song, free, and leaves the old one switched on', async () => {
        const { ola } = await ready();
        await bigDeck();
        await send('/api/host/game/start');
        const first = await secretCard();

        expect((await send('/api/host/game/repeat-turn', { turnId: await songId() })).status).toBe(204);

        const second = await secretCard();
        expect(second.spotifyId).not.toBe(first.spotifyId);
        expect(tokensOf(await tvView(), ola.playerId)).toBe(2);
        expect((await store.get<string[]>('switchedOffSongs'))?.value ?? []).toEqual([]);
      });

      it('undo of "Powtórz turę" brings the old song back', async () => {
        await ready();
        await bigDeck();
        await send('/api/host/game/start');
        const first = await secretCard();
        await send('/api/host/game/repeat-turn', { turnId: await songId() });

        expect((await send('/api/host/game/undo', { move: 'repeat-turn', depth: 1 })).status).toBe(204);

        expect((await secretCard()).spotifyId).toBe(first.spotifyId);
      });

      it('"+15 s" seeks the song of the turn on the speaker', async () => {
        await ready();
        await send('/api/host/game/start');

        expect((await send('/api/host/game/seek')).status).toBe(204);

        expect(music.calls.at(-1)).toEqual({ action: 'seek', deviceId: 'sonos-salon', deltaMs: 15_000 });
      });

      it('both are refused while paused', async () => {
        await ready();
        await bigDeck();
        await send('/api/host/game/start');
        await send('/api/host/game/pause');
        const calls = music.calls.length;

        expect(await errorOf(await send('/api/host/game/repeat-turn', { turnId: await songId() }))).toEqual([
          400,
          'paused',
        ]);
        expect(await errorOf(await send('/api/host/game/seek'))).toEqual([400, 'paused']);
        expect(music.calls).toHaveLength(calls);
      });
    });

    describe('disabling a song', () => {
      const switchedOffList = async () => (await store.get<string[]>('switchedOffSongs'))?.value ?? [];

      it('the host skip disables the song for good, costs nothing and gives the next card', async () => {
        const { ola } = await ready();
        await bigDeck();
        await send('/api/host/game/start');
        const first = await secretCard();

        expect((await send('/api/host/game/omit-song', { turnId: await songId() })).status).toBe(204);

        expect(await switchedOffList()).toEqual([first.spotifyId]);
        expect(tokensOf(await tvView(), ola.playerId)).toBe(2);
        const second = await secretCard();
        expect(second.spotifyId).not.toBe(first.spotifyId);
        await send('/api/host/game/end-game');
        await send('/api/host/game/start');
        const game = await createGameDocument(store).get();
        const cards = [game.table!.turn.card, ...game.table!.deck, ...game.players.flatMap((p) => p.timeline)];
        expect(cards.map(({ spotifyId }) => spotifyId)).not.toContain(first.spotifyId);
      });

      it('undo brings the song back into the turn and out of the switched-off songs', async () => {
        await ready();
        await bigDeck();
        await send('/api/host/game/start');
        const first = await secretCard();
        await send('/api/host/game/omit-song', { turnId: await songId() });

        expect((await send('/api/host/game/undo', { move: 'omit-song', depth: 1 })).status).toBe(204);

        expect(await switchedOffList()).toEqual([]);
        expect((await secretCard()).spotifyId).toBe(first.spotifyId);
      });

      it('the player skip for a token leaves the song switched on', async () => {
        const { ola } = await ready();
        await bigDeck();
        await send('/api/host/game/start');
        await send('/api/player/skip', {}, as(ola));

        expect(await switchedOffList()).toEqual([]);
      });

      it('a refused second click with the old song id disables no other song', async () => {
        await ready();
        await bigDeck();
        await send('/api/host/game/start');
        const first = await secretCard();
        const old = await songId();
        await send('/api/host/game/omit-song', { turnId: old });

        expect((await send('/api/host/game/omit-song', { turnId: old })).status).toBe(400);
        expect(await switchedOffList()).toEqual([first.spotifyId]);
        expect((await send('/api/host/game/omit-song', {})).status).toBe(400);
      });

      it('is refused while paused', async () => {
        await ready();
        await bigDeck();
        await send('/api/host/game/start');
        await send('/api/host/game/pause');

        expect(await errorOf(await send('/api/host/game/omit-song', { turnId: await songId() }))).toEqual([
          400,
          'paused',
        ]);
        expect(await switchedOffList()).toEqual([]);
      });
    });

    it('trades 3 tokens for a card on another phone turn and shows it on the TV', async () => {
      const { kasia, ola } = await ready();
      await bigDeck();
      await send('/api/host/game/start');
      await earnToken(ola);
      await send('/api/host/game/next');
      expect(tokensOf(await tvView(), ola.playerId)).toBe(3);

      expect((await send('/api/player/trade', {}, as(ola))).status).toBe(204);

      const view = await tvView();
      expect(tokensOf(view, ola.playerId)).toBe(0);
      expect(view.players.find((p) => p.id === ola.playerId)!.timeline).toHaveLength(3);
      expect(view.table!.trade).toMatchObject({ id: 1, playerId: ola.playerId });
      expect(view.table!.turn.playerId).toBe(kasia.playerId);
      expect(JSON.stringify(view)).not.toContain((await secretCard()).spotifyId);
      expect((await phoneView(kasia)).table!.trade).toEqual(view.table!.trade);
    });

    it('refuses a trade with 2 tokens, while paused, or with an empty deck', async () => {
      const { kasia, ola } = await ready();
      await send('/api/host/game/start');
      expect(await errorOf(await send('/api/player/trade', {}, as(kasia)))).toEqual([400, 'no-tokens']);
      await earnToken(ola);
      await send('/api/host/game/next');
      expect(await errorOf(await send('/api/player/trade', {}, as(ola)))).toEqual([400, 'deck-empty']);
      await send('/api/host/game/pause');
      expect(await errorOf(await send('/api/player/trade', {}, as(ola)))).toEqual([400, 'paused']);
      expect(tokensOf(await tvView(), ola.playerId)).toBe(3);
    });
  });

  describe('the Phone host and the Verdict', () => {
    const as = (joinedPlayer: JoinedPlayer) => ({ 'X-Player-Key': joinedPlayer.playerKey });
    const choosePhoneHost = (phoneHost: string | null) => send('/api/host/game/settings', { phoneHost });
    const phoneVerdict = async (joinedPlayer: JoinedPlayer, accepted = true) =>
      send('/api/player/phone-host/game/verdict', { accepted, turnId: await turnId() }, as(joinedPlayer));
    const removePlayer = (id: string) => fetch(`${url}/api/host/players/${id}`, { method: 'DELETE', headers: HOST });

    const openVerdict = async () => {
      const players = await ready();
      await send('/api/host/game/start');
      await send('/api/player/answer', { position: 1, mode: 'voice' }, as(players.ola));
      expect((await tvView()).table!.turn.reveal!.answer).toMatchObject({ verdict: 'pending' });

      return players;
    };

    it('takes the Verdict from the Phone host, also in their own Turn, and the first Verdict wins', async () => {
      const { kasia, ola } = await openVerdict();
      expect((await choosePhoneHost(ola.playerId)).status).toBe(204);
      expect((await tvView()).settings.phoneHost).toBe(ola.playerId);
      expect((await phoneView(ola)).phoneHost).not.toBeNull();
      expect((await phoneView(kasia)).phoneHost).toBeNull();

      expect((await phoneVerdict(ola)).status).toBe(204);

      expect((await tvView()).table!.turn.reveal!.answer).toMatchObject({ verdict: 'given', tokenGranted: true });
      expect((await tvView()).undo).toMatchObject({ move: 'verdict' });
      expect(await errorOf(await send('/api/host/game/verdict', { accepted: false, turnId: await turnId() }))).toEqual([
        400,
        'verdict-decided',
      ]);
    });

    it('refuses the Verdict from a phone when nobody is chosen, from another player and after the choice changed', async () => {
      const { kasia, ola } = await openVerdict();

      expect(await errorOf(await phoneVerdict(ola))).toEqual([400, 'not-phone-host']);

      await choosePhoneHost(kasia.playerId);
      expect(await errorOf(await phoneVerdict(ola))).toEqual([400, 'not-phone-host']);

      await choosePhoneHost(ola.playerId);
      await choosePhoneHost(null);
      expect(await errorOf(await phoneVerdict(ola))).toEqual([400, 'not-phone-host']);
      expect(await errorOf(await phoneVerdict(kasia))).toEqual([400, 'not-phone-host']);
      expect(
        (await send('/api/player/phone-host/game/verdict', { accepted: true, turnId: await turnId() })).status,
      ).toBe(400);
      expect((await tvView()).table!.turn.reveal!.answer).toMatchObject({ verdict: 'pending' });

      expect((await send('/api/host/game/verdict', { accepted: true, turnId: await turnId() })).status).toBe(204);
    });

    it('takes the right away from a removed Phone host and clears the choice', async () => {
      const { kasia } = await openVerdict();
      await choosePhoneHost(kasia.playerId);

      expect((await removePlayer(kasia.playerId)).status).toBe(204);

      expect((await tvView()).settings.phoneHost).toBeNull();
      expect(await errorOf(await phoneVerdict(kasia))).toEqual([400, 'not-phone-host']);
      expect((await tvView()).table!.turn.reveal!.answer).toMatchObject({ verdict: 'pending' });
    });

    it('chooses only a player with a phone', async () => {
      await ready();
      await send('/api/host/players', { name: 'Babcia' });
      const babcia = (await tvView()).players.find(({ name }) => name === 'Babcia')!;

      expect(await errorOf(await choosePhoneHost(babcia.id))).toEqual([400, 'no-player']);
      expect(await errorOf(await choosePhoneHost('nobody'))).toEqual([400, 'no-player']);
      expect((await tvView()).settings.phoneHost).toBeNull();
    });
  });

  describe('the host actions of the Phone host', () => {
    const as = (joinedPlayer: JoinedPlayer) => ({ 'X-Player-Key': joinedPlayer.playerKey });
    const choosePhoneHost = (phoneHost: string | null) => send('/api/host/game/settings', { phoneHost });
    const phoneHost = (path: string, joinedPlayer: JoinedPlayer, body: unknown = {}) =>
      send(`/api/player/phone-host${path}`, body, as(joinedPlayer));
    const removeAs = (id: string, headers: Record<string, string>) =>
      fetch(`${url}/api/player/phone-host/players/${id}`, { method: 'DELETE', headers });
    const switchedOffList = async () => (await store.get<string[]>('switchedOffSongs'))?.value ?? [];
    const bigDeck = () => send('/api/host/collections', { picked: ['fx-oldies', 'fx-mixed', 'fx-sunny'] });

    const startWithPhoneHost = async () => {
      const players = await ready();
      await bigDeck();
      await send('/api/host/game/start');
      await choosePhoneHost(players.kasia.playerId);

      return players;
    };

    it('gives the Phone host the turn id, the Undo, the Next and the settings in their view, and nobody else', async () => {
      const { kasia, ola } = await startWithPhoneHost();
      const tv = await tvView();

      expect((await phoneView(kasia)).phoneHost).toEqual({
        turnId: tv.turnId,
        undo: tv.undo,
        next: tv.next,
        settings: tv.settings,
      });
      expect((await phoneView(ola)).phoneHost).toBeNull();
    });

    it('pauses, resumes and presses Next from the phone, and Next is refused during a Pause', async () => {
      const { kasia, ola } = await startWithPhoneHost();
      await send('/api/player/answer', { position: 0 }, as(ola));

      expect((await phoneHost('/game/pause', kasia)).status).toBe(204);
      expect((await tvView()).table!.paused).toBe(true);
      expect(await errorOf(await phoneHost('/game/next', kasia))).toEqual([400, 'paused']);

      expect((await phoneHost('/game/resume', kasia)).status).toBe(204);
      expect((await tvView()).table!.paused).toBe(false);
      expect((await phoneHost('/game/next', kasia, { turnId: await songId() })).status).toBe(204);
      expect((await tvView()).table!.turn).toMatchObject({ playerId: kasia.playerId, step: 'placing' });
    });

    it('omits a song for good and takes it back with Undo, as the TV does', async () => {
      const { kasia } = await startWithPhoneHost();
      const first = await secretCard();

      expect((await phoneHost('/game/omit-song', kasia, { turnId: await songId() })).status).toBe(204);
      expect(await switchedOffList()).toEqual([first.spotifyId]);

      const { undo } = (await phoneView(kasia)).phoneHost!;
      expect((await phoneHost('/game/undo', kasia, { move: undo!.move, depth: undo!.depth })).status).toBe(204);
      expect(await switchedOffList()).toEqual([]);
      expect((await secretCard()).spotifyId).toBe(first.spotifyId);
    });

    it('repeats the Turn with a new song', async () => {
      const { kasia } = await startWithPhoneHost();
      const first = await secretCard();

      expect((await phoneHost('/game/repeat-turn', kasia, { turnId: await songId() })).status).toBe(204);

      expect((await secretCard()).spotifyId).not.toBe(first.spotifyId);
      expect(await switchedOffList()).toEqual([]);
    });

    it('adds a Phoneless player and removes a player in the Players window', async () => {
      const { kasia, ola } = await startWithPhoneHost();

      expect((await phoneHost('/players', kasia, { name: 'Babcia' })).status).toBe(204);
      expect((await tvView()).players.map(({ name }) => name)).toContain('Babcia');
      expect((await removeAs(ola.playerId, as(kasia))).status).toBe(204);
      expect((await tvView()).players.map(({ id }) => id)).not.toContain(ola.playerId);
    });

    it('changes the settings, but never the choice of the Phone host', async () => {
      const { kasia, ola } = await startWithPhoneHost();

      expect(
        (await phoneHost('/game/settings', kasia, { times: { selection: 90 }, answerMode: 'voice', songStart: 10 }))
          .status,
      ).toBe(204);
      expect((await tvView()).settings).toMatchObject({ times: { selection: 90 }, answerMode: 'voice', songStart: 10 });

      expect((await phoneHost('/game/settings', kasia, { phoneHost: ola.playerId })).status).toBe(400);
      expect((await phoneHost('/game/settings', kasia, { phoneHost: null })).status).toBe(400);
      expect((await tvView()).settings.phoneHost).toBe(kasia.playerId);
    });

    describe('refuses every action to a Player key that is not the Phone host', () => {
      const ACTIONS = [
        '/game/next',
        '/game/pause',
        '/game/resume',
        '/game/undo',
        '/game/omit-song',
        '/game/repeat-turn',
        '/game/settings',
        '/players',
      ];

      const expectAllRefused = async (joinedPlayer: JoinedPlayer | null) => {
        const headers = joinedPlayer ? as(joinedPlayer) : {};
        const before = await createGameDocument(store).get();

        for (const action of ACTIONS) {
          const res = await send(`/api/player/phone-host${action}`, { not: 'a valid body' }, headers);
          expect([action, ...(await errorOf(res))]).toEqual([action, 400, 'not-phone-host']);
        }

        expect(await errorOf(await removeAs(before.players[0].id, headers))).toEqual([400, 'not-phone-host']);
        expect(await createGameDocument(store).get()).toEqual(before);
      };

      it('another player, no key, no choice and a changed choice', async () => {
        const { kasia, ola } = await startWithPhoneHost();
        await expectAllRefused(ola);
        await expectAllRefused(null);

        await choosePhoneHost(null);
        await expectAllRefused(kasia);

        await choosePhoneHost(ola.playerId);
        await expectAllRefused(kasia);
      });

      it('a removed Phone host', async () => {
        const { kasia } = await startWithPhoneHost();
        await fetch(`${url}/api/host/players/${kasia.playerId}`, { method: 'DELETE', headers: HOST });

        await expectAllRefused(kasia);
      });
    });
  });

  describe('game end', () => {
    const as = (joinedPlayer: JoinedPlayer) => ({ 'X-Player-Key': joinedPlayer.playerKey });

    const playTurn = async (joinedPlayers: JoinedPlayer[]): Promise<number> => {
      const view = await tvView();
      const active = joinedPlayers.find(({ playerId }) => playerId === view.table!.turn.playerId)!;
      await send('/api/player/answer', { position: 0 }, as(active));

      return (await send('/api/host/game/next')).status;
    };

    it('saves the target in the lobby (5-20) and refuses it during a game', async () => {
      expect((await tvView()).target).toBe(10);
      expect((await send('/api/host/game/target', { target: 7 })).status).toBe(204);
      expect((await tvView()).target).toBe(7);
      expect((await send('/api/host/game/target', { target: 4 })).status).toBe(400);
      expect((await send('/api/host/game/target', { target: 21 })).status).toBe(400);
      expect((await send('/api/host/game/target', { target: 20 })).status).toBe(204);
      expect((await tvView()).target).toBe(20);
      expect((await send('/api/host/game/target', { target: 7 })).status).toBe(204);
      await ready();
      await send('/api/host/game/start');
      expect((await tvView()).table?.target).toBe(7);
      expect(await errorOf(await send('/api/host/game/target', { target: 9 }))).toEqual([400, 'already-started']);
    });

    it('saves the settings in the store, in the lobby and during a game, and refuses a time out of 5-180 s', async () => {
      expect((await tvView()).settings).toEqual({
        times: { selection: 60, answerVoice: 10, answerType: 20, steal: 10, thiefSelection: 10, autoAdvance: 20 },
        answerMode: 'type',
        songStart: 30,
        phoneHost: null,
      });
      expect(
        (await send('/api/host/game/settings', { times: { selection: 90 }, answerMode: 'voice', songStart: 0 })).status,
      ).toBe(204);
      await ready();
      await send('/api/host/game/start');
      expect((await send('/api/host/game/settings', { times: { autoAdvance: 30 } })).status).toBe(204);

      const saved = {
        times: { selection: 90, answerVoice: 10, answerType: 20, steal: 10, thiefSelection: 10, autoAdvance: 30 },
        answerMode: 'voice',
        songStart: 0,
        phoneHost: null,
      };
      expect((await tvView()).settings).toEqual(saved);
      expect((await createGameDocument(store).get()).settings).toEqual(saved);
      expect((await send('/api/host/game/settings', { times: { answerType: 4 } })).status).toBe(400);
      expect((await send('/api/host/game/settings', { times: { answerVoice: 181 } })).status).toBe(400);
      expect((await send('/api/host/game/settings', { answerMode: 'sing' })).status).toBe(400);
      expect((await send('/api/host/game/settings', { songStart: 91 })).status).toBe(400);
      expect((await tvView()).settings).toEqual(saved);
    });

    it('ends the game when the deck runs out and sends everybody the ranking', async () => {
      const joinedPlayers = Object.values(await ready());
      await send('/api/host/game/start');
      expect(await playTurn(joinedPlayers)).toBe(204);
      expect((await tvView()).phase).toBe('playing');
      expect(await playTurn(joinedPlayers)).toBe(204);

      const view = await tvView();
      expect(view.phase).toBe('ended');
      expect(view.standings).toHaveLength(2);
      expect((await phoneView(joinedPlayers[0])).standings).toEqual(view.standings);
      expect(await errorOf(await send('/api/host/game/next'))).toEqual([400, 'not-playing']);
      expect(await errorOf(await send('/api/player/trade', {}, as(joinedPlayers[0])))).toEqual([400, 'not-playing']);
    });

    it('plays again: the same players and target in the lobby, then a new start', async () => {
      const joinedPlayers = Object.values(await ready());
      await send('/api/host/game/start');
      await playTurn(joinedPlayers);
      await playTurn(joinedPlayers);
      expect((await tvView()).phase).toBe('ended');

      expect((await send('/api/host/game/end-game')).status).toBe(204);

      const lobby = await tvView();
      expect(lobby).toMatchObject({ phase: 'lobby', table: null, standings: null });
      expect(lobby.players.map(({ timeline }) => timeline.length)).toEqual([0, 0]);
      expect((await phoneView(joinedPlayers[0])).me.id).toBe(joinedPlayers[0].playerId);
      expect(await errorOf(await send('/api/host/game/end-game'))).toEqual([400, 'not-playing']);
      expect((await send('/api/host/game/start')).status).toBe(204);
      expect((await tvView()).phase).toBe('playing');
    });
  });
});
