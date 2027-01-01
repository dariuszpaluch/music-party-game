import type { CollectionCode } from '../../shared/collections';
import type { TvView, JoinedPlayer } from '../../shared/game';
import { KvDocument } from '../core';
import { createFakeMusic, type FakeMusic } from '../music/fakeMusic';
import { MusicError } from '../music/musicPlayer';
import { startedGame } from '../testing/gameFixtures';
import { errorOf, startTestParty, type TestParty } from '../testing/testParty';

const COVER = 'https://i.scdn.co/image/test-cover';
const FEW_COLLECTIONS: CollectionCode[] = ['fx-oldies', 'fx-mixed'];
const ALL_COLLECTIONS: CollectionCode[] = [...FEW_COLLECTIONS, 'fx-sunny'];

describe('game routes (start, Answer, next)', () => {
  let party: TestParty;
  let music: FakeMusic;
  let skewMs = 0;

  beforeEach(async () => {
    skewMs = 0;
    music = createFakeMusic();
    party = await startTestParty({
      music,
      stealMs: 0,
      covers: async () => COVER,
      now: () => new Date(Date.now() + skewMs),
    });
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    await party.stop();
  });

  const songId = async (): Promise<string> => (await party.tvView()).turnId ?? 'none';
  const turnId = async (): Promise<string> => (await party.tvView()).table!.turn.reveal?.turnId ?? 'none';
  const errorOrOk = async (res: Response) => (res.status === 204 ? 204 : errorOf(res));
  const secretCard = async () => startedGame(await party.game()).table.turn.card;

  const ready = async (collections = FEW_COLLECTIONS) => {
    const [kasia, ola] = await party.readyToStart({ players: ['Kasia', 'Ola'], collections });

    return { kasia, ola };
  };

  const started = async (collections = FEW_COLLECTIONS) => {
    const [kasia, ola] = await party.startGame({ players: ['Kasia', 'Ola'], collections });

    return { kasia, ola };
  };

  const playTurn = async (joinedPlayers: JoinedPlayer[]): Promise<number> => {
    const view = await party.tvView();
    const active = joinedPlayers.find(({ playerId }) => playerId === view.table!.turn.playerId)!;
    await party.send('/api/player/answer', { position: 0 }, active);

    return (await party.send('/api/host/game/next')).status;
  };

  /** The Deck of the default Collections has Cards for two Turns. */
  const playToTheEnd = async (joinedPlayers: JoinedPlayer[]): Promise<void> => {
    await playTurn(joinedPlayers);
    await playTurn(joinedPlayers);
    expect((await party.tvView()).phase).toBe('ended');
  };

  it('refuses the start with a clear code: no players, Spotify off, no speaker, too few cards', async () => {
    expect(await errorOf(await party.start())).toEqual({ status: 400, error: 'no-players' });
    await party.join('Kasia');
    expect(await errorOf(await party.start())).toEqual({ status: 400, error: 'not-connected' });
    await party.loginToSpotify();
    expect(await errorOf(await party.start())).toEqual({ status: 400, error: 'no-speaker' });
    await party.send('/api/host/music/speaker', { deviceId: 'sonos-salon' });
    await party.join('Ola');
    await party.join('Tomek');
    expect(await errorOf(await party.start())).toEqual({ status: 400, error: 'deck-empty' });
    expect((await party.tvView()).phase).toBe('lobby');
  });

  it('answers a refused Move with 400 and its refusal code, and saves nothing', async () => {
    const { kasia, ola } = await started();
    const before = await party.game();
    const other = before.table!.turn.playerId === kasia.playerId ? ola : kasia;

    const res = await party.send('/api/player/confirm', { position: 0 }, other);

    expect(await errorOf(res)).toEqual({ status: 400, error: 'not-your-turn' });
    expect(await party.game()).toEqual(before);
  });

  it('refuses a second start click while the first one still loads its cards', async () => {
    await ready();

    const statuses = await Promise.all([party.start(), party.start()]);

    expect(await Promise.all(statuses.map(errorOrOk))).toEqual([204, { status: 400, error: 'already-started' }]);
  });

  it('plays one full turn: start, Answer, reveal with the cover, next', async () => {
    const { kasia, ola } = await ready();

    expect((await party.start()).status).toBe(204);

    const started = await party.tvView();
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

    for (const view of [started, await party.phoneView(kasia), await party.phoneView(ola)]) {
      const json = JSON.stringify(view);
      [secret.songId, secret.title, secret.artist, `"year":${secret.year}`].forEach((part) =>
        expect(json).not.toContain(part),
      );
    }

    expect(await errorOf(await party.send('/api/player/answer', { position: 0 }, kasia))).toEqual({
      status: 400,
      error: 'not-your-turn',
    });
    expect(await errorOf(await party.send('/api/host/game/next'))).toEqual({ status: 400, error: 'not-revealed' });
    expect((await party.send('/api/player/answer', { position: 0 }, ola)).status).toBe(204);

    const revealed = await party.phoneView(kasia);
    expect(revealed.table!.turn).toMatchObject({ step: 'revealed', position: 0 });
    expect(revealed.table!.turn.reveal).toEqual({
      turnId: expect.any(String),
      card: { title: secret.title, artist: secret.artist, year: secret.year },
      cover: COVER,
      outcome: 'right',
      answer: { title: '', artist: '', mode: 'type', verdict: 'pending', tokenGranted: false },
      steals: [],
      stolenBy: null,
      timedOutThief: null,
    });
    expect(revealed.players.find(({ id }) => id === ola.playerId)!.timeline).toHaveLength(2);

    expect((await party.send('/api/host/game/next')).status).toBe(204);
    const second = await party.tvView();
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

  it('plays the Song at the Reveal volume on retry after the reveal, and shows the cover', async () => {
    const { ola } = await started();
    await party.send('/api/player/answer', { position: 0 }, ola);
    const { songId } = await secretCard();
    const before = music.calls.length;

    expect((await party.send('/api/host/game/retry')).status).toBe(204);

    expect(music.calls.slice(before)).toEqual([
      { action: 'setVolume', deviceId: 'sonos-salon', percent: 50 },
      { action: 'play', deviceId: 'sonos-salon', trackUri: `spotify:track:${songId}`, positionMs: 30_000 },
    ]);
    expect((await party.phoneView(ola)).table!.turn.reveal!.cover).toBe(COVER);
  });

  it('refuses a bad position and a phone without a Player key', async () => {
    const { ola } = await started();

    expect(await errorOf(await party.send('/api/player/answer', { position: 5 }, ola))).toEqual({
      status: 400,
      error: 'bad-position',
    });
    expect((await party.send('/api/player/answer', { position: 'x' }, ola)).status).toBe(400);
    expect((await party.send('/api/player/answer', { position: 0 }, { playerKey: 'nope' })).status).toBe(404);
  });

  it('starts the game even when the speaker fails, shows the problem and plays on retry', async () => {
    await ready();
    await party.send('/api/host/music/speaker', { deviceId: 'sonos-lazienka' });

    expect((await party.start()).status).toBe(204);
    expect((await party.tvView()).problem).toBe('speaker-offline');

    await party.send('/api/host/music/speaker', { deviceId: 'sonos-kuchnia' });
    expect((await party.send('/api/host/game/retry')).status).toBe(204);
    expect((await party.tvView()).problem).toBeNull();
    expect(music.calls.at(-1)).toMatchObject({ action: 'play', deviceId: 'sonos-kuchnia' });
  });

  describe('the id of the play of the song', () => {
    const playId = async () => (await party.tvView()).songPlayId;

    const host = async (...actions: string[]) => {
      for (const action of actions) {
        expect((await party.send(`/api/host/game/${action}`)).status).toBe(204);
      }
    };

    it('is null after a failed start, and the retry gives one', async () => {
      await ready();
      await party.send('/api/host/music/speaker', { deviceId: 'sonos-lazienka' });
      expect((await party.start()).status).toBe(204);
      expect(await playId()).toBeNull();

      await party.send('/api/host/music/speaker', { deviceId: 'sonos-kuchnia' });
      await host('retry');

      expect(await playId()).toEqual(expect.any(String));
    });

    it.each([['retry'], ['replay-song']])('is new after "%s" of a song that plays', async (action) => {
      await started();
      const before = await playId();

      await host(action);

      expect(await playId()).not.toBe(before);
    });

    it('stays when "Resume" only resumes, and is new when "Resume" plays the song from its start', async () => {
      await started();
      const before = await playId();

      await host('pause', 'resume');
      expect(await playId()).toBe(before);

      music.loseLogin();
      await host('pause');
      await party.loginToSpotify();
      await host('resume');
      expect(await playId()).not.toBe(before);
    });

    it('stays after an Undo in the same song', async () => {
      const { ola } = await started();
      const before = await playId();
      expect((await party.send('/api/player/answer', { position: 1 }, ola)).status).toBe(204);

      const { undo } = await party.tvView();
      expect((await party.send('/api/host/game/undo', undo)).status).toBe(204);

      expect(await playId()).toBe(before);
    });
  });

  describe('the typed answer and the tokens', () => {
    const tokensOf = (view: TvView, id: string) => view.players.find((p) => p.id === id)!.tokens;

    it('gives a token at once for a loose match, with no verdict for the host to give', async () => {
      const { ola } = await started();
      const secret = await secretCard();
      const answered = await party.send(
        '/api/player/answer',
        { position: 1, title: ` ${secret.title.toUpperCase()} `, artist: secret.artist.toLowerCase() },
        ola,
      );
      expect(answered.status).toBe(204);

      const revealed = await party.tvView();
      expect(revealed.table!.turn.reveal!.answer).toEqual({
        title: secret.title.toUpperCase(),
        artist: secret.artist.toLowerCase(),
        mode: 'type',
        verdict: 'given',
        tokenGranted: true,
      });
      expect(tokensOf(revealed, ola.playerId)).toBe(3);
      expect(
        await errorOf(await party.send('/api/host/game/verdict', { accepted: false, turnId: await turnId() })),
      ).toEqual({ status: 400, error: 'verdict-decided' });
      expect(tokensOf(await party.tvView(), ola.playerId)).toBe(3);
    });

    it('waits for the host after a spoken, a wrong and an empty answer, then "+1 żeton" or "Nie" decides', async () => {
      const { ola } = await started();
      const open = { title: '', artist: '', mode: 'voice', verdict: 'pending', tokenGranted: false };

      await party.send('/api/player/answer', { position: 1, title: 'ignored', mode: 'voice' }, ola);
      expect((await party.tvView()).table!.turn.reveal!.answer).toEqual(open);
      expect(tokensOf(await party.tvView(), ola.playerId)).toBe(2);

      expect((await party.send('/api/host/game/verdict', { accepted: true, turnId: await turnId() })).status).toBe(204);
      expect((await party.tvView()).table!.turn.reveal!.answer).toMatchObject({ verdict: 'given', tokenGranted: true });
      expect(tokensOf(await party.tvView(), ola.playerId)).toBe(3);

      const { undo } = await party.tvView();
      expect(undo).toMatchObject({ move: 'verdict' });
      expect((await party.send('/api/host/game/undo', { move: 'verdict', depth: undo!.depth })).status).toBe(204);
      expect((await party.tvView()).table!.turn.reveal!.answer).toEqual(open);
      expect(tokensOf(await party.tvView(), ola.playerId)).toBe(2);

      expect((await party.send('/api/host/game/verdict', { accepted: false, turnId: await turnId() })).status).toBe(
        204,
      );
      expect((await party.tvView()).table!.turn.reveal!.answer).toMatchObject({ verdict: 'none', tokenGranted: false });
      expect(tokensOf(await party.tvView(), ola.playerId)).toBe(2);
    });

    it('auto-advance: no countdown while the verdict is open, one after it; "stop" removes it for this reveal', async () => {
      const { ola } = await started();
      await party.send('/api/player/answer', { position: 1, title: '', mode: 'voice' }, ola);
      expect((await party.tvView()).table!.turn.clock).toBeNull();

      await party.send('/api/host/game/verdict', { accepted: false, turnId: await turnId() });
      expect((await party.tvView()).table!.turn.clock).toMatchObject({
        name: 'autoAdvance',
        frozen: false,
        durationMs: 20_000,
      });

      expect((await party.send('/api/host/game/stop-auto-advance', { turnId: 'old-turn' })).status).toBe(204);
      expect((await party.tvView()).table!.turn.clock).toMatchObject({ name: 'autoAdvance' });
      expect((await party.send('/api/host/game/stop-auto-advance', { turnId: await turnId() })).status).toBe(204);
      expect((await party.tvView()).table!.turn.clock).toBeNull();
      expect((await party.send('/api/host/game/next')).status).toBe(204);
      expect((await party.tvView()).table!.turn.clock).toMatchObject({ name: 'selection' });
    });

    it('"next" with the id of a turn that is over is a no-op success: a lost race does not skip a player', async () => {
      const { ola } = await started();
      await party.send('/api/player/answer', { position: 1, title: '', mode: 'voice' }, ola);
      const revealedId = await turnId();

      expect((await party.send('/api/host/game/next', { turnId: revealedId })).status).toBe(204);
      const after = await party.tvView();
      expect(after.table!.turn.step).toBe('placing');

      expect((await party.send('/api/host/game/next', { turnId: revealedId })).status).toBe(204);
      const same = (await party.tvView()).table!;
      expect([same.turn.playerId, same.turn.step, same.round]).toEqual([
        after.table!.turn.playerId,
        'placing',
        after.table!.round,
      ]);
    });

    it('keeps the typed answer out of the views before the reveal', async () => {
      const { kasia, ola } = await started();
      await party.send('/api/player/answer', { position: 9, title: 'Typed Secret', artist: 'Typed Artist' }, ola);

      for (const view of [await party.tvView(), await party.phoneView(kasia), await party.phoneView(ola)]) {
        expect(JSON.stringify(view)).not.toContain('Typed');
      }
    });

    it('refuses a verdict before the reveal', async () => {
      await started();
      const { id } = (await party.game()).table!.turn;

      expect(await errorOf(await party.send('/api/host/game/verdict', { accepted: true, turnId: id }))).toEqual({
        status: 400,
        error: 'not-revealed',
      });
      expect((await party.send('/api/host/game/verdict', { accepted: 'yes', turnId: id })).status).toBe(400);
    });

    it('refuses a typed answer that is too long', async () => {
      const { ola } = await started();

      const res = await party.send('/api/player/answer', { position: 0, title: 'x'.repeat(81) }, ola);

      expect(res.status).toBe(400);
      expect((await party.tvView()).table!.turn.step).toBe('placing');
    });
  });
  describe('host turn controls', () => {
    const SALON = { deviceId: 'sonos-salon' };
    const removePlayer = (id: string) => party.remove(`/api/host/players/${id}`);
    const answerAs = (joinedPlayer: JoinedPlayer, body: object = { position: 0 }) =>
      party.send('/api/player/answer', body, joinedPlayer);

    it('refuses a phone Answer and "Next" during a pause, until the host resumes', async () => {
      const { ola } = await started();

      expect((await party.send('/api/host/game/pause')).status).toBe(204);

      expect((await party.tvView()).table!.paused).toBe(true);
      expect(await errorOf(await answerAs(ola))).toEqual({ status: 400, error: 'paused' });
      expect(await errorOf(await party.send('/api/host/game/next'))).toEqual({ status: 400, error: 'paused' });
      expect((await party.tvView()).table!.turn.position).toBeNull();

      expect((await party.send('/api/host/game/resume')).status).toBe(204);

      expect((await answerAs(ola)).status).toBe(204);
    });

    it('shows a pause that the speaker refuses as a music problem, not as an error answer', async () => {
      await started();
      music.player.pause = () => Promise.reject(new MusicError('speaker-offline'));

      expect((await party.send('/api/host/game/pause')).status).toBe(204);

      const view = await party.tvView();
      expect(view.table!.paused).toBe(true);
      expect(view.problem).toBe('speaker-offline');
    });

    it('refuses an Answer and a Confirmed selection after the Selection deadline, when the ClockTimer fires too late', async () => {
      const { ola } = await started();
      skewMs = 61_000;

      expect(await errorOf(await party.send('/api/player/confirm', { position: 0 }, ola))).toEqual({
        status: 400,
        error: 'time-over',
      });
      expect(await errorOf(await party.send('/api/player/answer', { position: 0 }, ola))).toEqual({
        status: 400,
        error: 'time-over',
      });
      expect((await party.tvView()).table!.turn).toMatchObject({ step: 'placing', position: null });
    });

    it('runs the Selection clock: frozen while paused, full again after an undo; "Zakończ turę" is gone', async () => {
      const { ola } = await started();
      const clock = async () => (await party.tvView()).table!.turn.clock!;

      expect((await clock()).remainingMs).toBeGreaterThan(55_000);
      await party.send('/api/host/game/pause');
      const frozen = await clock();
      expect(frozen.frozen).toBe(true);
      expect((await clock()).remainingMs).toBe(frozen.remainingMs);
      await party.send('/api/host/game/resume');

      await answerAs(ola);
      expect((await party.tvView()).table!.turn.clock).toBeNull();
      expect((await party.send('/api/host/game/undo', { move: 'answer', depth: 1 })).status).toBe(204);
      expect(await clock()).toMatchObject({ frozen: false, durationMs: 60_000 });
      expect((await clock()).remainingMs).toBeGreaterThan(55_000);

      expect((await party.send('/api/host/game/end-turn')).status).toBe(404);
    });

    it('adds a Phoneless player in the lobby and during the game, under the phone name rules', async () => {
      await party.join('Kasia');
      expect((await party.send('/api/host/players', { name: 'Babcia' })).status).toBe(204);
      expect(await errorOf(await party.send('/api/host/players', { name: 'BABCIA' }))).toEqual({
        status: 400,
        error: 'name-taken',
      });

      const view = await party.tvView();
      expect(view.players.map(({ name, phone }) => [name, phone])).toEqual([
        ['Kasia', true],
        ['Babcia', false],
      ]);
    });

    it('lets a phone join during the game: card and 2 tokens now, a place in the order next round', async () => {
      const { kasia, ola } = await started();

      const tomek = await party.join('Tomek');

      const view = await party.phoneView(tomek);
      expect(view.me).toMatchObject({ name: 'Tomek', tokens: 2 });
      expect(view.me.timeline).toHaveLength(1);
      expect(view.table).toMatchObject({ order: [ola.playerId, kasia.playerId], turnSkip: [tomek.playerId] });
      expect(await errorOf(await answerAs(tomek))).toEqual({ status: 400, error: 'not-your-turn' });
      expect((await party.tvView()).players).toHaveLength(3);
    });

    it('refuses a join in a running game when the deck has no card left', async () => {
      await started();
      await party.join('Tomek');

      expect(await errorOf(await party.send('/api/join', { name: 'Zofia' }))).toEqual({
        status: 400,
        error: 'no-cards',
      });
    });

    it('tells the phone of a removed player and keeps the others going', async () => {
      const { kasia, ola } = await started();

      expect((await removePlayer(kasia.playerId)).status).toBe(204);

      const view = await party.tvView();
      expect(view.players.map(({ id }) => id)).toEqual([ola.playerId]);
      expect(view.table!.order).toEqual([ola.playerId]);
      expect(await party.phoneView(kasia)).toEqual({ removed: true });
      expect(await errorOf(await answerAs(kasia))).toEqual({ status: 404, error: 'no-player-key' });
      expect((await removePlayer('nope')).status).toBe(400);
    });

    it('gives the next player a new card at once when the active player is removed', async () => {
      const { kasia, ola } = await started();
      const before = await secretCard();

      expect((await removePlayer(ola.playerId)).status).toBe(204);

      const view = await party.tvView();
      expect(view.table!.turn).toMatchObject({ playerId: kasia.playerId, step: 'placing' });
      expect((await secretCard()).songId).not.toBe(before.songId);
    });

    it('sends resume to the speaker on a resume of a running game, e.g. after a pause in the Spotify app', async () => {
      await started();
      const calls = music.calls.length;

      expect((await party.send('/api/host/game/resume')).status).toBe(204);

      expect(music.calls.slice(calls)).toEqual([{ action: 'resume', ...SALON }]);
    });

    it('refuses a retry during a pause and keeps the speaker silent', async () => {
      await started();
      await party.send('/api/host/game/pause');
      const calls = music.calls.length;

      expect(await errorOf(await party.send('/api/host/game/retry'))).toEqual({ status: 400, error: 'paused' });

      expect(music.calls).toHaveLength(calls);
    });

    it('plays the song again from the start on "Zagraj od nowa", also with no problem shown', async () => {
      await started();
      const calls = music.calls.length;

      expect((await party.send('/api/host/game/replay-song')).status).toBe(204);

      const trackUri = `spotify:track:${(await secretCard()).songId}`;
      expect(music.calls.slice(calls)).toEqual([
        { action: 'setVolume', ...SALON, percent: 25 },
        { action: 'play', ...SALON, trackUri, positionMs: 30_000 },
      ]);
    });

    it('shows the position the active phone points at on the TV, and refuses it from another phone', async () => {
      const { kasia, ola } = await started();
      const active = (await party.tvView()).table!.turn.playerId === kasia.playerId ? kasia : ola;
      const other = active === kasia ? ola : kasia;
      const confirm = (joinedPlayer: JoinedPlayer, position: number) =>
        party.send('/api/player/confirm', { position }, joinedPlayer);

      expect((await confirm(active, 1)).status).toBe(204);
      expect((await party.tvView()).table!.turn).toMatchObject({
        position: null,
        confirmedSelection: 1,
        ask: 'open',
        clock: { name: 'ask' },
      });
      expect((await confirm(active, 0)).status).toBe(204);
      expect((await party.tvView()).table!.turn).toMatchObject({ confirmedSelection: 0, clock: { name: 'ask' } });
      expect(await errorOf(await confirm(other, 0))).toEqual({ status: 400, error: 'not-your-turn' });
      expect(await errorOf(await confirm(active, 5))).toEqual({ status: 400, error: 'bad-position' });

      await answerAs(active, { position: 0 });
      expect((await party.tvView()).table!.turn.confirmedSelection).toBeNull();
    });

    it('keeps a Selection off the TV: only the own phone gets it, and it starts no Answer step', async () => {
      const { kasia, ola } = await started();
      const active = (await party.tvView()).table!.turn.playerId === kasia.playerId ? kasia : ola;
      const other = active === kasia ? ola : kasia;
      const select = (joinedPlayer: JoinedPlayer, position: number) =>
        party.send('/api/player/select', { position }, joinedPlayer);

      expect((await select(active, 1)).status).toBe(204);
      expect((await party.tvView()).table!.turn).toMatchObject({
        position: null,
        confirmedSelection: null,
        clock: { name: 'selection' },
      });
      expect((await party.phoneView(active)).selection).toBe(1);
      expect((await party.phoneView(other)).selection).toBeNull();
      expect(await errorOf(await select(other, 0))).toEqual({ status: 400, error: 'not-your-turn' });
      expect(await errorOf(await select(active, 5))).toEqual({ status: 400, error: 'bad-position' });

      await party.send('/api/player/confirm', { position: 1 }, active);
      expect((await party.tvView()).table!.turn).toMatchObject({ confirmedSelection: 1, clock: { name: 'ask' } });
    });

    it('answers "Znasz tytuł i wykonawcę?": TAK starts the Answer step, NIE reveals with no answer, both undoable', async () => {
      const { kasia, ola } = await started();
      const active = (await party.tvView()).table!.turn.playerId === kasia.playerId ? kasia : ola;
      const other = active === kasia ? ola : kasia;
      const ask = (joinedPlayer: JoinedPlayer, knows: unknown) =>
        party.send('/api/player/ask', { knows }, joinedPlayer);

      expect(await errorOf(await ask(active, true))).toEqual({ status: 400, error: 'not-your-turn' });
      await party.send('/api/player/confirm', { position: 1 }, active);
      expect(await errorOf(await ask(other, true))).toEqual({ status: 400, error: 'not-your-turn' });
      expect((await ask(active, 'tak')).status).toBe(400);

      expect((await ask(active, true)).status).toBe(204);
      expect((await party.tvView()).table!.turn).toMatchObject({ ask: 'yes', clock: { name: 'answerStep' } });
      expect((await party.tvView()).undo).toMatchObject({ move: 'ask-yes' });
      await party.send('/api/host/game/undo', { move: 'ask-yes', depth: 1 });
      expect((await party.tvView()).table!.turn).toMatchObject({ ask: 'open', clock: { name: 'ask' } });

      expect((await ask(active, false)).status).toBe(204);
      expect((await party.tvView()).table!.turn).toMatchObject({
        step: 'revealed',
        ask: 'no',
        reveal: { answer: { title: '', verdict: 'none' } },
      });
      expect((await party.tvView()).undo).toMatchObject({ move: 'ask-no' });
    });

    it('refuses "Zagraj od nowa" during a pause', async () => {
      await started();
      await party.send('/api/host/game/pause');

      expect(await errorOf(await party.send('/api/host/game/replay-song'))).toEqual({ status: 400, error: 'paused' });
    });

    it('sets only the Quiet volume on the speaker before the reveal, and the Reveal volume after it', async () => {
      const { kasia, ola } = await started();
      const calls = music.calls.length;

      await party.send('/api/host/music/reveal-volume', { percent: 80 });
      expect(music.calls).toHaveLength(calls);
      await party.send('/api/host/music/quiet-volume', { percent: 30 });
      expect(music.calls.at(-1)).toEqual({ action: 'setVolume', ...SALON, percent: 30 });

      await answerAs((await party.tvView()).table!.turn.playerId === kasia.playerId ? kasia : ola);
      const revealed = music.calls.length;
      await party.send('/api/host/music/quiet-volume', { percent: 10 });
      expect(music.calls).toHaveLength(revealed);
    });

    it('ends a running game: the lobby comes back with the same players', async () => {
      await started();

      expect((await party.send('/api/host/game/end-game')).status).toBe(204);

      const lobby = await party.tvView();
      expect(lobby).toMatchObject({ phase: 'lobby', table: null });
      expect(lobby.players.map(({ name }) => name)).toEqual(['Kasia', 'Ola']);
    });

    it('lets a removed phone join again as a new player', async () => {
      const { kasia } = await started();
      await removePlayer(kasia.playerId);

      const again = await party.join('Kasia');

      expect(again.playerId).not.toBe(kasia.playerId);
      expect((await party.phoneView(again)).me.name).toBe('Kasia');
    });
  });
  describe('skip and trade', () => {
    const tokensOf = (view: TvView, id: string) => view.players.find((p) => p.id === id)!.tokens;

    const earnToken = async (joinedPlayer: JoinedPlayer) => {
      const { title, artist } = await secretCard();
      await party.send('/api/player/answer', { position: 0, title, artist }, joinedPlayer);
    };

    it('skips my song for 1 token: a new card comes, and nothing leaks', async () => {
      const { kasia, ola } = await started(ALL_COLLECTIONS);
      const first = await secretCard();

      expect((await party.send('/api/player/skip', {}, ola)).status).toBe(204);

      const view = await party.tvView();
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
      expect(second.songId).not.toBe(first.songId);
      const seen = [view, await party.phoneView(kasia), await party.phoneView(ola)].map((each) => JSON.stringify(each));
      seen.forEach((json) =>
        [second.songId, second.title, second.artist].forEach((part) => expect(json).not.toContain(part)),
      );
    });

    it('refuses a skip from a phone that is not on turn, with no tokens, after the reveal, or while paused', async () => {
      const { kasia, ola } = await started(ALL_COLLECTIONS);
      expect(await errorOf(await party.send('/api/player/skip', {}, kasia))).toEqual({
        status: 400,
        error: 'not-your-turn',
      });
      await party.send('/api/host/game/pause');
      expect(await errorOf(await party.send('/api/player/skip', {}, ola))).toEqual({ status: 400, error: 'paused' });
      await party.send('/api/host/game/resume');
      await party.send('/api/player/skip', {}, ola);
      await party.send('/api/player/skip', {}, ola);
      expect(await errorOf(await party.send('/api/player/skip', {}, ola))).toEqual({ status: 400, error: 'no-tokens' });
      expect((await party.send('/api/player/skip', {}, { playerKey: 'nope' })).status).toBe(404);
      expect(tokensOf(await party.tvView(), ola.playerId)).toBe(0);
    });

    describe('seeking', () => {
      it('"+15 s" seeks the song of the turn on the speaker', async () => {
        await started();

        expect((await party.send('/api/host/game/seek')).status).toBe(204);

        expect(music.calls.at(-1)).toEqual({ action: 'seek', deviceId: 'sonos-salon', deltaMs: 15_000 });
      });

      it('is refused while paused', async () => {
        await started(ALL_COLLECTIONS);
        await party.send('/api/host/game/pause');
        const calls = music.calls.length;

        expect(await errorOf(await party.send('/api/host/game/seek'))).toEqual({ status: 400, error: 'paused' });
        expect(music.calls).toHaveLength(calls);
      });
    });

    describe('disabling a song', () => {
      const switchedOffList = async () => (await party.store.get<string[]>('switchedOffSongs'))?.value ?? [];

      it('the host skip disables the song for good, costs nothing and gives the next card', async () => {
        const { ola } = await started(ALL_COLLECTIONS);
        const first = await secretCard();

        expect((await party.send('/api/host/game/omit-song', { turnId: await songId() })).status).toBe(204);

        expect(await switchedOffList()).toEqual([first.songId]);
        expect(tokensOf(await party.tvView(), ola.playerId)).toBe(2);
        const second = await secretCard();
        expect(second.songId).not.toBe(first.songId);
        await party.send('/api/host/game/end-game');
        await party.start();
        const game = startedGame(await party.game());
        const cards = [game.table.turn.card, ...game.table.deck, ...game.players.flatMap((p) => p.timeline)];
        expect(cards.map(({ songId }) => songId)).not.toContain(first.songId);
      });

      it('undo brings the song back into the turn and out of the switched-off songs', async () => {
        await started(ALL_COLLECTIONS);
        const first = await secretCard();
        await party.send('/api/host/game/omit-song', { turnId: await songId() });

        expect((await party.send('/api/host/game/undo', { move: 'omit-song', depth: 1 })).status).toBe(204);

        expect(await switchedOffList()).toEqual([]);
        expect((await secretCard()).songId).toBe(first.songId);
      });

      it('after the reveal, takes back the Card and the Token, and undo gives them again', async () => {
        const { ola } = await started(ALL_COLLECTIONS);
        const first = await secretCard();
        await earnToken(ola);
        const revealed = startedGame(await party.game());

        expect((await party.send('/api/host/game/omit-song', { turnId: await songId() })).status).toBe(204);

        const { players, table } = startedGame(await party.game());
        expect(await switchedOffList()).toEqual([first.songId]);
        expect(tokensOf(await party.tvView(), ola.playerId)).toBe(2);
        expect(players.flatMap(({ timeline }) => timeline).map(({ songId }) => songId)).not.toContain(first.songId);
        expect(table.turn).toMatchObject({ playerId: ola.playerId, step: 'placing' });

        const { undo } = await party.tvView();
        expect((await party.send('/api/host/game/undo', { move: undo!.move, depth: undo!.depth })).status).toBe(204);

        expect(startedGame(await party.game()).players).toEqual(revealed.players);
        expect(await switchedOffList()).toEqual([]);
      });

      it('the player skip for a token leaves the song switched on', async () => {
        const { ola } = await started(ALL_COLLECTIONS);
        await party.send('/api/player/skip', {}, ola);

        expect(await switchedOffList()).toEqual([]);
      });

      it('a refused second click with the old song id disables no other song', async () => {
        await started(ALL_COLLECTIONS);
        const first = await secretCard();
        const old = await songId();
        await party.send('/api/host/game/omit-song', { turnId: old });

        expect((await party.send('/api/host/game/omit-song', { turnId: old })).status).toBe(400);
        expect(await switchedOffList()).toEqual([first.songId]);
        expect((await party.send('/api/host/game/omit-song', {})).status).toBe(400);
      });

      it('is refused while paused', async () => {
        await started(ALL_COLLECTIONS);
        await party.send('/api/host/game/pause');

        expect(await errorOf(await party.send('/api/host/game/omit-song', { turnId: await songId() }))).toEqual({
          status: 400,
          error: 'paused',
        });
        expect(await switchedOffList()).toEqual([]);
      });
    });

    it('trades 3 tokens for a card on another phone turn and shows it on the TV', async () => {
      const { kasia, ola } = await started(ALL_COLLECTIONS);
      await earnToken(ola);
      await party.send('/api/host/game/next');
      expect(tokensOf(await party.tvView(), ola.playerId)).toBe(3);

      expect((await party.send('/api/player/trade', {}, ola)).status).toBe(204);

      const view = await party.tvView();
      expect(tokensOf(view, ola.playerId)).toBe(0);
      expect(view.players.find((p) => p.id === ola.playerId)!.timeline).toHaveLength(3);
      expect(view.table!.trade).toMatchObject({ id: 1, playerId: ola.playerId });
      expect(view.table!.turn.playerId).toBe(kasia.playerId);
      expect(JSON.stringify(view)).not.toContain((await secretCard()).songId);
      expect((await party.phoneView(kasia)).table!.trade).toEqual(view.table!.trade);
    });

    it('refuses a trade with 2 tokens, while paused, or with an empty deck', async () => {
      const { kasia, ola } = await started();
      expect(await errorOf(await party.send('/api/player/trade', {}, kasia))).toEqual({
        status: 400,
        error: 'no-tokens',
      });
      await earnToken(ola);
      await party.send('/api/host/game/next');
      expect(await errorOf(await party.send('/api/player/trade', {}, ola))).toEqual({
        status: 400,
        error: 'deck-empty',
      });
      await party.send('/api/host/game/pause');
      expect(await errorOf(await party.send('/api/player/trade', {}, ola))).toEqual({ status: 400, error: 'paused' });
      expect(tokensOf(await party.tvView(), ola.playerId)).toBe(3);
    });
  });

  describe('the Phone host and the Verdict', () => {
    const choosePhoneHost = (phoneHost: string | null) => party.send('/api/host/game/settings', { phoneHost });
    const phoneVerdict = async (joinedPlayer: JoinedPlayer, accepted = true) =>
      party.send('/api/player/phone-host/game/verdict', { accepted, turnId: await turnId() }, joinedPlayer);
    const removePlayer = (id: string) => party.remove(`/api/host/players/${id}`);

    const openVerdict = async () => {
      const players = await started();
      await party.send('/api/player/answer', { position: 1, mode: 'voice' }, players.ola);
      expect((await party.tvView()).table!.turn.reveal!.answer).toMatchObject({ verdict: 'pending' });

      return players;
    };

    it('takes the Verdict from the Phone host, also in their own Turn, and the first Verdict wins', async () => {
      const { kasia, ola } = await openVerdict();
      expect((await choosePhoneHost(ola.playerId)).status).toBe(204);
      expect((await party.tvView()).settings.phoneHost).toBe(ola.playerId);
      expect((await party.phoneView(ola)).phoneHost).not.toBeNull();
      expect((await party.phoneView(kasia)).phoneHost).toBeNull();

      expect((await phoneVerdict(ola)).status).toBe(204);

      expect((await party.tvView()).table!.turn.reveal!.answer).toMatchObject({ verdict: 'given', tokenGranted: true });
      expect((await party.tvView()).undo).toMatchObject({ move: 'verdict' });
      expect(
        await errorOf(await party.send('/api/host/game/verdict', { accepted: false, turnId: await turnId() })),
      ).toEqual({ status: 400, error: 'verdict-decided' });
    });

    it('refuses the Verdict from a phone when nobody is chosen, from another player and after the choice changed', async () => {
      const { kasia, ola } = await openVerdict();

      expect(await errorOf(await phoneVerdict(ola))).toEqual({ status: 400, error: 'not-phone-host' });

      await choosePhoneHost(kasia.playerId);
      expect(await errorOf(await phoneVerdict(ola))).toEqual({ status: 400, error: 'not-phone-host' });

      await choosePhoneHost(ola.playerId);
      await choosePhoneHost(null);
      expect(await errorOf(await phoneVerdict(ola))).toEqual({ status: 400, error: 'not-phone-host' });
      expect(await errorOf(await phoneVerdict(kasia))).toEqual({ status: 400, error: 'not-phone-host' });
      expect(
        (await party.send('/api/player/phone-host/game/verdict', { accepted: true, turnId: await turnId() })).status,
      ).toBe(400);
      expect((await party.tvView()).table!.turn.reveal!.answer).toMatchObject({ verdict: 'pending' });

      expect((await party.send('/api/host/game/verdict', { accepted: true, turnId: await turnId() })).status).toBe(204);
    });

    it('takes the right away from a removed Phone host and clears the choice', async () => {
      const { kasia } = await openVerdict();
      await choosePhoneHost(kasia.playerId);

      expect((await removePlayer(kasia.playerId)).status).toBe(204);

      expect((await party.tvView()).settings.phoneHost).toBeNull();
      expect(await errorOf(await phoneVerdict(kasia))).toEqual({ status: 400, error: 'not-phone-host' });
      expect((await party.tvView()).table!.turn.reveal!.answer).toMatchObject({ verdict: 'pending' });
    });

    it('chooses only a player with a phone', async () => {
      await ready();
      await party.send('/api/host/players', { name: 'Babcia' });
      const babcia = (await party.tvView()).players.find(({ name }) => name === 'Babcia')!;

      expect(await errorOf(await choosePhoneHost(babcia.id))).toEqual({ status: 400, error: 'no-player' });
      expect(await errorOf(await choosePhoneHost('nobody'))).toEqual({ status: 400, error: 'no-player' });
      expect((await party.tvView()).settings.phoneHost).toBeNull();
    });
  });

  describe('the host actions of the Phone host', () => {
    const NO_STREAM = { collections: '', music: '' };
    const choosePhoneHost = (phoneHost: string | null) => party.send('/api/host/game/settings', { phoneHost });
    const phoneHost = (path: string, joinedPlayer: JoinedPlayer, body: unknown = {}) =>
      party.send(`/api/player/phone-host${path}`, body, joinedPlayer);
    const removeAs = (id: string, joinedPlayer?: JoinedPlayer) =>
      party.remove(`/api/player/phone-host/players/${id}`, joinedPlayer);
    const switchedOffList = async () => (await party.store.get<string[]>('switchedOffSongs'))?.value ?? [];

    const startWithPhoneHost = async () => {
      const players = await started(ALL_COLLECTIONS);
      await choosePhoneHost(players.kasia.playerId);

      return players;
    };

    it('gives the Phone host the turn id, the Undo, the Next and the settings in their view, and nobody else', async () => {
      const { kasia, ola } = await startWithPhoneHost();
      const tv = await party.tvView();

      expect((await party.phoneView(kasia)).phoneHost).toEqual({
        turnId: tv.turnId,
        undo: tv.undo,
        next: tv.next,
        canOmitSong: tv.canOmitSong,
        settings: tv.settings,
        hostDataVersions: NO_STREAM,
      });
      expect((await party.phoneView(ola)).phoneHost).toBeNull();
    });

    it('gives the Phone host the settings in the Lobby and the Undo on the results, and nobody else', async () => {
      const { kasia, ola } = await started();
      await choosePhoneHost(kasia.playerId);
      await playToTheEnd([kasia, ola]);
      const { undo } = await party.tvView();

      expect(undo).not.toBeNull();
      expect((await party.phoneView(kasia)).phoneHost).toEqual({ undo });
      expect((await party.phoneView(ola)).phoneHost).toBeNull();

      await party.send('/api/host/game/end-game');
      const { settings } = await party.tvView();

      expect((await party.phoneView(kasia)).phoneHost).toEqual({
        settings,
        hostDataVersions: NO_STREAM,
        introId: null,
      });
      expect((await party.phoneView(ola)).phoneHost).toBeNull();
    });

    it('goes back from the results to the last Turn with Undo', async () => {
      const { kasia, ola } = await started();
      await choosePhoneHost(kasia.playerId);
      await playToTheEnd([kasia, ola]);
      const { undo } = await party.tvView();

      expect((await phoneHost('/game/undo', kasia, { move: undo!.move, depth: undo!.depth })).status).toBe(204);
      expect(await party.tvView()).toMatchObject({ phase: 'playing', table: { turn: { step: 'revealed' } } });
    });

    it.each([
      ['a running game', async () => undefined],
      ['the results', playToTheEnd],
    ])('ends the game from %s, and refuses a second click in the Lobby', async (_place, reach) => {
      const { kasia, ola } = await started();
      await choosePhoneHost(kasia.playerId);
      await reach([kasia, ola]);

      expect((await phoneHost('/game/end-game', kasia)).status).toBe(204);
      expect(await party.tvView()).toMatchObject({ phase: 'lobby', settings: { phoneHost: kasia.playerId } });
      expect(await errorOf(await phoneHost('/game/end-game', kasia))).toEqual({ status: 400, error: 'not-playing' });
    });

    it('refuses End game when the choice of the Phone host changes in flight', async () => {
      const { kasia } = await startWithPhoneHost();
      const readGame = KvDocument.prototype.get;
      jest.spyOn(KvDocument.prototype, 'get').mockImplementationOnce(async function (this: KvDocument<unknown>) {
        const stateBeforeTheChange = await readGame.call(this);
        await choosePhoneHost(null);

        return stateBeforeTheChange;
      });

      expect(await errorOf(await phoneHost('/game/end-game', kasia))).toEqual({ status: 400, error: 'not-phone-host' });
      expect((await party.tvView()).phase).toBe('playing');
    });

    it('pauses, resumes and presses Next from the phone, and Next is refused during a Pause', async () => {
      const { kasia, ola } = await startWithPhoneHost();
      await party.send('/api/player/answer', { position: 0 }, ola);

      expect((await phoneHost('/game/pause', kasia)).status).toBe(204);
      expect((await party.tvView()).table!.paused).toBe(true);
      expect(await errorOf(await phoneHost('/game/next', kasia))).toEqual({ status: 400, error: 'paused' });

      expect((await phoneHost('/game/resume', kasia)).status).toBe(204);
      expect((await party.tvView()).table!.paused).toBe(false);
      expect((await phoneHost('/game/next', kasia, { turnId: await songId() })).status).toBe(204);
      expect((await party.tvView()).table!.turn).toMatchObject({ playerId: kasia.playerId, step: 'placing' });
    });

    it('omits a song for good and takes it back with Undo, as the TV does', async () => {
      const { kasia } = await startWithPhoneHost();
      const first = await secretCard();

      expect((await phoneHost('/game/omit-song', kasia, { turnId: await songId() })).status).toBe(204);
      expect(await switchedOffList()).toEqual([first.songId]);

      const { undo } = await party.tvView();
      expect((await phoneHost('/game/undo', kasia, { move: undo!.move, depth: undo!.depth })).status).toBe(204);
      expect(await switchedOffList()).toEqual([]);
      expect((await secretCard()).songId).toBe(first.songId);
    });

    it('adds a Phoneless player and removes a player in the Players window', async () => {
      const { kasia, ola } = await startWithPhoneHost();

      expect((await phoneHost('/players', kasia, { name: 'Babcia' })).status).toBe(204);
      expect((await party.tvView()).players.map(({ name }) => name)).toContain('Babcia');
      expect((await removeAs(ola.playerId, kasia)).status).toBe(204);
      expect((await party.tvView()).players.map(({ id }) => id)).not.toContain(ola.playerId);
    });

    it('changes the settings, but never the choice of the Phone host', async () => {
      const { kasia, ola } = await startWithPhoneHost();

      expect(
        (await phoneHost('/game/settings', kasia, { times: { selection: 90 }, answerMode: 'voice', songStart: 10 }))
          .status,
      ).toBe(204);
      expect((await party.tvView()).settings).toMatchObject({
        times: { selection: 90 },
        answerMode: 'voice',
        songStart: 10,
      });

      expect((await phoneHost('/game/settings', kasia, { phoneHost: ola.playerId })).status).toBe(400);
      expect((await phoneHost('/game/settings', kasia, { phoneHost: null })).status).toBe(400);
      expect((await party.tvView()).settings.phoneHost).toBe(kasia.playerId);
    });

    it('changes the Target in the Lobby, in the range of the TV, but not in a running game', async () => {
      const { kasia } = await ready();
      await choosePhoneHost(kasia.playerId);
      const changeTarget = (target: number) => phoneHost('/game/target', kasia, { target });

      expect((await changeTarget(4)).status).toBe(400);
      expect((await changeTarget(21)).status).toBe(400);
      expect((await changeTarget(5)).status).toBe(204);
      expect((await party.tvView()).target).toBe(5);
      expect((await changeTarget(20)).status).toBe(204);
      expect((await party.tvView()).target).toBe(20);

      await party.start();
      expect(await errorOf(await changeTarget(7))).toEqual({ status: 400, error: 'already-started' });
      expect((await party.tvView()).table?.target).toBe(20);
    });

    it('refuses a new Target when the choice of the Phone host changes in flight', async () => {
      const { kasia } = await ready();
      await choosePhoneHost(kasia.playerId);
      const readGame = KvDocument.prototype.get;
      jest.spyOn(KvDocument.prototype, 'get').mockImplementationOnce(async function (this: KvDocument<unknown>) {
        const stateBeforeTheChange = await readGame.call(this);
        await choosePhoneHost(null);

        return stateBeforeTheChange;
      });

      expect(await errorOf(await phoneHost('/game/target', kasia, { target: 7 }))).toEqual({
        status: 400,
        error: 'not-phone-host',
      });
      expect((await party.tvView()).target).toBe(10);
    });

    describe('refuses every action to a Player key that is not the Phone host', () => {
      const ACTIONS = [
        '/game/next',
        '/game/pause',
        '/game/resume',
        '/game/undo',
        '/game/omit-song',
        '/game/settings',
        '/game/target',
        '/game/end-game',
        '/game/start-intro',
        '/game/stop-intro',
        '/game/start',
        '/players',
      ];

      const expectAllRefused = async (joinedPlayer?: JoinedPlayer) => {
        const before = await party.game();

        for (const action of ACTIONS) {
          const res = await party.send(`/api/player/phone-host${action}`, { not: 'a valid body' }, joinedPlayer);
          expect({ action, ...(await errorOf(res)) }).toEqual({ action, status: 400, error: 'not-phone-host' });
        }

        expect(await errorOf(await removeAs(before.players[0].id, joinedPlayer))).toEqual({
          status: 400,
          error: 'not-phone-host',
        });
        expect(await party.game()).toEqual(before);
      };

      it('another player, no key, no choice and a changed choice', async () => {
        const { kasia, ola } = await startWithPhoneHost();
        await expectAllRefused(ola);
        await expectAllRefused();

        await choosePhoneHost(null);
        await expectAllRefused(kasia);

        await choosePhoneHost(ola.playerId);
        await expectAllRefused(kasia);
      });

      it('a removed Phone host', async () => {
        const { kasia } = await startWithPhoneHost();
        await party.remove(`/api/host/players/${kasia.playerId}`);

        await expectAllRefused(kasia);
      });
    });
  });

  describe('game end', () => {
    it('saves the target in the lobby (5-20) and refuses it during a game', async () => {
      expect((await party.tvView()).target).toBe(10);
      expect((await party.send('/api/host/game/target', { target: 7 })).status).toBe(204);
      expect((await party.tvView()).target).toBe(7);
      expect((await party.send('/api/host/game/target', { target: 4 })).status).toBe(400);
      expect((await party.send('/api/host/game/target', { target: 21 })).status).toBe(400);
      expect((await party.send('/api/host/game/target', { target: 20 })).status).toBe(204);
      expect((await party.tvView()).target).toBe(20);
      expect((await party.send('/api/host/game/target', { target: 7 })).status).toBe(204);
      await started();
      expect((await party.tvView()).table?.target).toBe(7);
      expect(await errorOf(await party.send('/api/host/game/target', { target: 9 }))).toEqual({
        status: 400,
        error: 'already-started',
      });
    });

    it('saves the settings in the store, in the lobby and during a game, and refuses a time out of 5-180 s', async () => {
      expect((await party.tvView()).settings).toEqual({
        times: { selection: 60, answerVoice: 10, answerType: 20, steal: 10, thiefSelection: 10, autoAdvance: 20 },
        answerMode: 'type',
        songStart: 30,
        phoneHost: null,
      });
      expect(
        (await party.send('/api/host/game/settings', { times: { selection: 90 }, answerMode: 'voice', songStart: 0 }))
          .status,
      ).toBe(204);
      await started();
      expect((await party.send('/api/host/game/settings', { times: { autoAdvance: 30 } })).status).toBe(204);

      const saved = {
        times: { selection: 90, answerVoice: 10, answerType: 20, steal: 10, thiefSelection: 10, autoAdvance: 30 },
        answerMode: 'voice',
        songStart: 0,
        phoneHost: null,
      };
      expect((await party.tvView()).settings).toEqual(saved);
      expect((await party.game()).settings).toEqual(saved);
      expect((await party.send('/api/host/game/settings', { times: { answerType: 4 } })).status).toBe(400);
      expect((await party.send('/api/host/game/settings', { times: { answerVoice: 181 } })).status).toBe(400);
      expect((await party.send('/api/host/game/settings', { answerMode: 'sing' })).status).toBe(400);
      expect((await party.send('/api/host/game/settings', { songStart: 91 })).status).toBe(400);
      expect((await party.tvView()).settings).toEqual(saved);
    });

    it('ends the game when the deck runs out and sends everybody the ranking', async () => {
      const joinedPlayers = Object.values(await started());
      expect(await playTurn(joinedPlayers)).toBe(204);
      expect((await party.tvView()).phase).toBe('playing');
      expect(await playTurn(joinedPlayers)).toBe(204);

      const view = await party.tvView();
      expect(view.phase).toBe('ended');
      expect(view.standings).toHaveLength(2);
      expect((await party.phoneView(joinedPlayers[0])).standings).toEqual(view.standings);
      expect(await errorOf(await party.send('/api/host/game/next'))).toEqual({ status: 400, error: 'not-playing' });
      expect(await errorOf(await party.send('/api/player/trade', {}, joinedPlayers[0]))).toEqual({
        status: 400,
        error: 'not-playing',
      });
    });

    it('plays again: the same players and target in the lobby, then a new start', async () => {
      const joinedPlayers = Object.values(await started());
      await playTurn(joinedPlayers);
      await playTurn(joinedPlayers);
      expect((await party.tvView()).phase).toBe('ended');

      expect((await party.send('/api/host/game/end-game')).status).toBe(204);

      const lobby = await party.tvView();
      expect(lobby).toMatchObject({ phase: 'lobby', table: null, standings: null });
      expect(lobby.players.map(({ timeline }) => timeline.length)).toEqual([0, 0]);
      expect((await party.phoneView(joinedPlayers[0])).me.id).toBe(joinedPlayers[0].playerId);
      expect(await errorOf(await party.send('/api/host/game/end-game'))).toEqual({ status: 400, error: 'not-playing' });
      expect((await party.start()).status).toBe(204);
      expect((await party.tvView()).phase).toBe('playing');
    });
  });
});

describe('the clock of the app', () => {
  it('ends the Steal window by itself after an Answer', async () => {
    const maxChecks = 200;
    const msBetweenChecks = 10;
    const party = await startTestParty({ stealMs: 50 });

    try {
      const guests = await party.startGame({ players: ['Kasia', 'Ola'], collections: FEW_COLLECTIONS });
      const step = async () => startedGame(await party.game()).table.turn.step;
      const { playerId } = startedGame(await party.game()).table.turn;
      const active = guests.find((guest) => guest.playerId === playerId)!;

      expect((await party.send('/api/player/answer', { position: 0 }, active)).status).toBe(204);

      for (let check = 0; check < maxChecks && (await step()) !== 'revealed'; check += 1) {
        await new Promise((resolve) => setTimeout(resolve, msBetweenChecks));
      }

      expect(await step()).toBe('revealed');
    } finally {
      await party.stop();
    }
  });
});
