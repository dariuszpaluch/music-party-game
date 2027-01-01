import type { JoinedPlayer } from '../../shared/game';
import { KvDocument, KvStore } from '../core';
import { createFakeMusic } from '../music/fakeMusic';
import { MusicError } from '../music/musicPlayer';
import { LINK_ONLY_GUESTS, startLinkOnlyApp } from '../testing/linkOnlyApp';
import { errorOf, startTestParty, type TestParty } from '../testing/testParty';

const START_INTRO = '/api/host/game/start-intro';
const STOP_INTRO = '/api/host/game/stop-intro';
const START_GAME = '/api/host/game/start';
const GUESTS = { players: ['Kasia', 'Ola'] };
const GONE = { status: 400, error: 'intro-over' };
const STARTED = { status: 400, error: 'already-started' };
const DONE = 204;

describe('the Intro', () => {
  let party: TestParty;
  let store: KvStore;

  beforeEach(async () => {
    store = new KvStore(':memory:');
    party = await startTestParty({ store });
  });
  afterEach(async () => {
    await party.stop();
    store.close();
  });

  const send = async (route: string, body?: object) => {
    const res = await party.send(route, body);

    return res.status === DONE ? DONE : errorOf(res);
  };

  const runningIntro = async (): Promise<string | null> => {
    const game = await party.game();

    return game.phase === 'lobby' ? game.introId : null;
  };

  const startIntro = async (): Promise<string> => {
    expect(await send(START_INTRO)).toBe(DONE);

    return (await runningIntro())!;
  };

  it('is refused when the game cannot start: no players, no Spotify, no Speaker, too few Cards', async () => {
    const refusals = [await send(START_INTRO)];
    await party.join('Kasia');
    refusals.push(await send(START_INTRO));
    await party.loginToSpotify();
    refusals.push(await send(START_INTRO));
    await party.send('/api/host/music/speaker', { deviceId: 'sonos-salon' });
    await party.join('Ola');
    await party.join('Tomek');
    refusals.push(await send(START_INTRO));

    expect(refusals).toEqual(
      ['no-players', 'not-connected', 'no-speaker', 'deck-empty'].map((error) => ({ status: 400, error })),
    );
    expect(await runningIntro()).toBeNull();
  });

  it('runs in the Lobby: a guest can join, and the phones show the normal Lobby', async () => {
    const [kasia] = await party.readyToStart(GUESTS);
    const before = await party.phoneView(kasia);

    const introId = await startIntro();

    expect(await party.tvView()).toMatchObject({ phase: 'lobby', introId });
    expect(await party.phoneView(kasia)).toEqual(before);
    await party.join('Tomek');
    expect(await runningIntro()).toBe(introId);

    expect(await send(START_GAME, { introId })).toBe(DONE);
    const { phase, introId: inGame, players } = await party.tvView();
    expect({ phase, inGame, names: players.map(({ name }) => name) }).toEqual({
      phase: 'playing',
      inGame: null,
      names: ['Kasia', 'Ola', 'Tomek'],
    });
  });

  it('starts once when two screens start it together', async () => {
    await party.readyToStart(GUESTS);

    const answers = await Promise.all([send(START_INTRO), send(START_INTRO)]);

    expect(answers).toEqual(expect.arrayContaining([DONE, STARTED]));
    expect(await runningIntro()).not.toBeNull();
  });

  it('starts one game for two clicks, and a return to the Lobby after them does not end it', async () => {
    await party.readyToStart(GUESTS);
    const introId = await startIntro();

    const answers = await Promise.all([send(START_GAME, { introId }), send(START_GAME, { introId })]);

    expect(answers).toEqual(expect.arrayContaining([DONE, STARTED]));
    const game = await party.game();
    const afterTheStart = [
      await send(STOP_INTRO, { introId }),
      await send(START_GAME, { introId }),
      await send(START_INTRO),
    ];
    expect(afterTheStart).toEqual([STARTED, STARTED, STARTED]);
    expect(await party.game()).toEqual(game);
  });

  it('goes back to the same Lobby, and then a start of the old Intro starts nothing, also when a new one runs', async () => {
    await party.readyToStart(GUESTS);
    await party.send('/api/host/game/target', { target: 7 });
    const lobby = await party.game();
    const collections = async () => (await fetch(`${party.url}/api/host/collections`)).json();
    const pickedBefore = await collections();
    const oldIntro = await startIntro();

    expect(await send(STOP_INTRO, { introId: oldIntro })).toBe(DONE);

    expect(await party.game()).toEqual(lobby);
    expect(await collections()).toEqual(pickedBefore);
    expect(await send(START_GAME, { introId: oldIntro })).toEqual(GONE);

    const newIntro = await startIntro();
    expect(newIntro).not.toBe(oldIntro);
    expect(await send(START_GAME, { introId: oldIntro })).toEqual(GONE);
    expect(await send(STOP_INTRO, { introId: oldIntro })).toEqual(GONE);
    expect(await runningIntro()).toBe(newIntro);
    expect((await party.game()).phase).toBe('lobby');
  });

  it('closes when the game cannot start at its end, so the host can fix the problem in the Lobby', async () => {
    const [kasia, ola] = await party.readyToStart(GUESTS);
    const introId = await startIntro();
    await party.remove(`/api/host/players/${kasia.playerId}`);
    await party.remove(`/api/host/players/${ola.playerId}`);

    expect(await send(START_GAME, { introId })).toEqual({
      status: 400,
      error: 'no-players',
    });

    expect(await runningIntro()).toBeNull();
  });

  it('refuses a start that names no Intro', async () => {
    await party.readyToStart(GUESTS);
    await startIntro();

    expect((await party.send(START_GAME)).status).toBe(400);
    expect((await party.game()).phase).toBe('lobby');
  });

  it('still runs after a restart of the server', async () => {
    await party.readyToStart(GUESTS);
    const introId = await startIntro();

    await party.stop();
    party = await startTestParty({ store });

    expect(await runningIntro()).toBe(introId);
  });

  it('opens a Lobby saved before the app knew the Intro', async () => {
    await party.readyToStart(GUESTS);
    const lobby = await party.game();
    const { dataVersion, data } = (await store.get<{
      dataVersion: number;
      data: Record<string, unknown>;
    }>('game'))!.value;
    const { introId: _introId, ...oldData } = data;
    await party.stop();
    await store.put('game', { dataVersion, data: oldData });
    party = await startTestParty({ store });

    expect(await party.game()).toEqual(lobby);
  });

  describe('from the phone of the Phone host', () => {
    const PHONE_HOST = '/api/player/phone-host/game';
    const NOT_PHONE_HOST = { status: 400, error: 'not-phone-host' };
    let kasia: JoinedPlayer;
    let ola: JoinedPlayer;

    const choosePhoneHost = (phoneHost: string | null) => party.send('/api/host/game/settings', { phoneHost });

    const sendFrom = async (player: JoinedPlayer, action: string, body?: object) => {
      const res = await party.send(`${PHONE_HOST}${action}`, body, player);

      return res.status === DONE ? DONE : errorOf(res);
    };

    const introOnPhone = async (player: JoinedPlayer) => {
      const { phase, phoneHost } = await party.phoneView(player);

      return phase === 'lobby' ? phoneHost?.introId : phase;
    };

    beforeEach(async () => {
      [kasia, ola] = await party.readyToStart(GUESTS);
      await choosePhoneHost(kasia.playerId);
    });

    it('starts on the TV, goes back to the Lobby, and starts the game with "Zaczynamy"', async () => {
      expect(await sendFrom(kasia, '/start-intro')).toBe(DONE);
      const stoppedIntro = await runningIntro();
      expect(await party.tvView()).toMatchObject({
        phase: 'lobby',
        introId: stoppedIntro,
      });

      expect(await sendFrom(kasia, '/stop-intro', { introId: stoppedIntro })).toBe(DONE);
      expect(await runningIntro()).toBeNull();

      expect(await sendFrom(kasia, '/start-intro')).toBe(DONE);
      expect(await sendFrom(kasia, '/start', { introId: stoppedIntro })).toEqual(GONE);
      expect(await sendFrom(kasia, '/start', { introId: await runningIntro() })).toBe(DONE);
      expect((await party.tvView()).phase).toBe('playing');
    });

    it('is in the view of the Phone host only, also when the TV started it', async () => {
      const olaBefore = await party.phoneView(ola);
      const introId = await startIntro();

      expect(await introOnPhone(kasia)).toBe(introId);
      expect(await party.phoneView(ola)).toEqual(olaBefore);
      expect(JSON.stringify(olaBefore)).not.toContain('introId');

      await choosePhoneHost(ola.playerId);
      expect(await introOnPhone(ola)).toBe(introId);
      expect(await introOnPhone(kasia)).toBeUndefined();
    });

    it.each(['/start-intro', '/stop-intro', '/start'])(
      '%s changes nothing when the choice of the Phone host changes in flight',
      async (action) => {
        const introId = action === '/start-intro' ? null : await startIntro();
        const before = await party.game();
        const readGame = KvDocument.prototype.get;
        jest.spyOn(KvDocument.prototype, 'get').mockImplementationOnce(async function (this: KvDocument<unknown>) {
          const stateBeforeTheChange = await readGame.call(this);
          await choosePhoneHost(null);

          return stateBeforeTheChange;
        });

        expect(await sendFrom(kasia, action, { introId })).toEqual(NOT_PHONE_HOST);

        expect(await party.game()).toEqual({
          ...before,
          settings: { ...before.settings, phoneHost: null },
        });
      },
    );

    it('closes the Intro and gives the reason when the start is refused after the phone lost the role', async () => {
      await party.stop();
      const music = createFakeMusic();

      music.track = async () => {
        await choosePhoneHost(null);

        throw new MusicError('failed');
      };

      party = await startLinkOnlyApp({ music });
      [kasia] = await party.readyToStart(LINK_ONLY_GUESTS);
      await choosePhoneHost(kasia.playerId);
      const introId = await startIntro();

      expect(await sendFrom(kasia, '/start', { introId })).toEqual({ status: 400, error: 'spotify-failed' });
      expect(await party.game()).toMatchObject({ phase: 'lobby', introId: null, settings: { phoneHost: null } });
    });
  });
});
