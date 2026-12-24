import type { JoinedPlayer } from '../../shared/game';
import { KvDocument } from '../core';
import { startedGame } from '../testing/gameFixtures';
import { errorOf, startTestParty, type TestParty } from '../testing/testParty';
import type { GameState } from './state';

const STEAL_WINDOW_MS = 60_000;

describe('the Moves of a Phone', () => {
  let party: TestParty;
  let active: JoinedPlayer;
  let others: JoinedPlayer[];

  beforeEach(async () => {
    party = await startTestParty({ stealMs: STEAL_WINDOW_MS });
    const joinedPlayers = await party.startGame({ players: ['Kasia', 'Ola', 'Tomek'] });
    const { playerId } = startedGame(await party.game()).table.turn;
    active = joinedPlayers.find((player) => player.playerId === playerId)!;
    others = joinedPlayers.filter((player) => player !== active);
  });
  afterEach(() => party.stop());

  const turnOf = (state: GameState) => startedGame(state).table.turn;

  it.each([
    ['select', { position: 0 }],
    ['confirm', { position: 0 }],
    ['ask', { knows: true }],
    ['answer', { position: 0 }],
    ['steal/claim', {}],
    ['steal/pass', {}],
    ['steal/select', { position: 0 }],
    ['steal', { position: 0 }],
    ['skip', {}],
    ['trade', {}],
  ])('refuses %s with an unknown Player key', async (address, body) => {
    const before = await party.game();
    const res = await party.send(
      `/api/player/${address}`,
      { ...body, playerId: active.playerId, playerKey: active.playerKey },
      { playerKey: 'nope' },
    );

    expect(await errorOf(res)).toEqual({ status: 404, error: 'no-player-key' });
    expect(await party.game()).toEqual(before);
  });

  it.each([
    ['select', { position: -1 }, 'position: Too small: expected number to be >=0'],
    ['confirm', { position: 'x' }, 'position: Invalid input: expected number, received string'],
    ['ask', { knows: 'yes' }, 'knows: Invalid input: expected boolean, received string'],
    ['answer', { position: 0, title: 5 }, 'title: Invalid input: expected string, received number'],
    ['steal/select', {}, 'position: Invalid input: expected number, received undefined'],
    ['steal', {}, 'position: Invalid input: expected number, received undefined'],
  ])('refuses %s with a bad body before it reads the Player key', async (address, body, error) => {
    expect(await errorOf(await party.send(`/api/player/${address}`, body, { playerKey: 'nope' }))).toEqual({
      status: 400,
      error: error,
    });
  });

  it.each([
    ['select', { position: 0 }, 'not-your-turn'],
    ['confirm', { position: 0 }, 'not-your-turn'],
    ['ask', { knows: true }, 'not-your-turn'],
    ['answer', { position: 0 }, 'not-your-turn'],
    ['skip', {}, 'not-your-turn'],
    ['trade', {}, 'no-tokens'],
  ])('refuses %s of a player who names the Active player in the body', async (address, data, refusal) => {
    await party.send('/api/player/confirm', { position: 0 }, active);
    const before = await party.game();
    const sender = { playerId: active.playerId, by: 'host', turnId: turnOf(before).id };

    expect(await errorOf(await party.send(`/api/player/${address}`, { ...data, ...sender }, others[0]))).toEqual({
      status: 400,
      error: refusal,
    });
    expect(await party.game()).toEqual(before);
  });

  it('gives a Steal to the owner of the Player key, not to the player in the body', async () => {
    const sender = { playerId: others[1].playerId, by: 'host' };
    await party.send('/api/player/answer', { position: 0 }, active);

    expect((await party.send('/api/player/steal/claim', sender, others[0])).status).toBe(204);
    expect(turnOf(await party.game())).toMatchObject({ thief: { playerId: others[0].playerId } });
    expect((await party.send('/api/player/steal', { ...sender, position: 1 }, others[0])).status).toBe(204);
    expect(turnOf(await party.game())).toMatchObject({ steals: [{ playerId: others[0].playerId, position: 1 }] });
  });

  it('counts a pass for the owner of the Player key, not for the player in the body', async () => {
    await party.send('/api/player/answer', { position: 0 }, active);

    expect((await party.send('/api/player/steal/pass', { playerId: others[1].playerId }, others[0])).status).toBe(204);
    expect(turnOf(await party.game())).toMatchObject({ passed: [others[0].playerId] });
  });

  it('takes a Move that carries no data with any JSON body', async () => {
    expect((await party.send('/api/player/skip', [], active)).status).toBe(204);
  });
});

describe('the Moves of the Host', () => {
  const NO_TURN_ID = 'turnId: Invalid input: expected string, received undefined';
  const PHONE_HOST = '/api/player/phone-host/game';
  const phoneHostMoves: [string, object][] = [
    ['next', {}],
    ['verdict', { accepted: true }],
    ['omit-song', {}],
    ['repeat-turn', {}],
  ];
  const tvOnlyMoves: [string, object][] = [
    ['stop-auto-advance', {}],
    ['host-play/confirm', { position: 0 }],
    ['host-play/answer', { position: 0 }],
    ['host-play/steal/claim', { playerId: 'any' }],
    ['host-play/steal', { playerId: 'any', position: 0 }],
    ['host-play/end-steal', {}],
    ['host-play/trade', { playerId: 'any' }],
  ];
  let party: TestParty;

  beforeEach(async () => {
    party = await startTestParty({ stealMs: STEAL_WINDOW_MS });
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    await party.stop();
  });

  const turnId = async (): Promise<string> => startedGame(await party.game()).table.turn.id;
  const switchedOffSongs = async () => (await party.store.get<string[]>('switchedOffSongs'))?.value ?? [];

  const reveal = async (): Promise<void> => {
    await party.send('/api/host/game/host-play/answer', { turnId: await turnId(), position: 0 });
    await party.send('/api/host/game/host-play/end-steal', { turnId: await turnId() });
  };

  const startWithPhoneHost = async (): Promise<JoinedPlayer> => {
    const [kasia] = await party.startGame({ players: ['Kasia', 'Ola'] });
    await party.send('/api/host/game/settings', { phoneHost: kasia.playerId });

    return kasia;
  };

  it.each([
    ['omit-song', {}, 'stale-turn'],
    ['repeat-turn', {}, 'stale-turn'],
    ['host-play/confirm', { position: 0 }, 'stale-turn'],
    ['host-play/answer', { position: 0 }, 'stale-turn'],
    ['host-play/steal/claim', { playerId: 'any' }, 'stale-turn'],
    ['host-play/steal', { playerId: 'any', position: 0 }, 'stale-turn'],
    ['host-play/end-steal', {}, 'stale-turn'],
    ['verdict', { accepted: true }, 'stale-turn'],
  ])('refuses %s with an old turnId', async (address, data, refusal) => {
    await party.startGame({ players: [], phoneless: ['Babcia', 'Dziadek'] });
    const before = await party.game();

    expect(await errorOf(await party.send(`/api/host/game/${address}`, { ...data, turnId: 'old' }))).toEqual({
      status: 400,
      error: refusal,
    });
    expect(await party.game()).toEqual(before);
    expect(await switchedOffSongs()).toEqual([]);
  });

  it('after the reveal, refuses a Verdict with an old turnId and ignores Next and the stop of the Auto-advance', async () => {
    await party.startGame({ players: [], phoneless: ['Babcia', 'Dziadek'] });
    await reveal();
    const before = await party.game();

    expect(await errorOf(await party.send('/api/host/game/verdict', { accepted: true, turnId: 'old' }))).toEqual({
      status: 400,
      error: 'stale-turn',
    });
    expect((await party.send('/api/host/game/next', { turnId: 'old' })).status).toBe(204);
    expect((await party.send('/api/host/game/stop-auto-advance', { turnId: 'old' })).status).toBe(204);
    expect(await party.game()).toEqual(before);
  });

  it('plays Next with no body on the current Turn', async () => {
    await party.startGame({ players: [], phoneless: ['Babcia', 'Dziadek'] });
    await reveal();
    const revealed = await turnId();
    const res = await fetch(`${party.url}/api/host/game/next`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });

    expect(res.status).toBe(204);
    expect(await turnId()).not.toBe(revealed);
  });

  it.each([
    ['next', { turnId: 5 }, 'turnId: Invalid input: expected string, received number'],
    ['stop-auto-advance', {}, NO_TURN_ID],
    ['verdict', { turnId: 'any' }, 'accepted: Invalid input: expected boolean, received undefined'],
    ['omit-song', {}, NO_TURN_ID],
    ['repeat-turn', {}, NO_TURN_ID],
    ['host-play/confirm', { turnId: 'any', position: -1 }, 'position: Too small: expected number to be >=0'],
    ['host-play/answer', { position: 0 }, NO_TURN_ID],
    ['host-play/steal/claim', { turnId: 'any' }, 'playerId: Invalid input: expected string, received undefined'],
    [
      'host-play/steal',
      { turnId: 'any', playerId: 'any' },
      'position: Invalid input: expected number, received undefined',
    ],
    ['host-play/end-steal', {}, NO_TURN_ID],
    ['host-play/trade', {}, 'playerId: Invalid input: expected string, received undefined'],
  ])('refuses %s with a bad body', async (address, body, error) => {
    expect(await errorOf(await party.send(`/api/host/game/${address}`, body))).toEqual({ status: 400, error });
  });

  it.each([...phoneHostMoves, ...tvOnlyMoves])('wants the host key for %s from the TV', async (address, data) => {
    await party.stop();
    party = await startTestParty({ hostKey: 'party-key' });

    expect(await errorOf(await party.send(`/api/host/game/${address}`, { ...data, turnId: 'any' }))).toEqual({
      status: 401,
      error: 'host-key',
    });
  });

  it.each(tvOnlyMoves)('refuses %s of the Phone host', async (address, data) => {
    const kasia = await startWithPhoneHost();
    const before = await party.game();
    const body = { ...data, turnId: await turnId() };

    expect(await errorOf(await party.send(`${PHONE_HOST}/${address}`, body, kasia))).toEqual({
      status: 404,
      error: 'not-found',
    });
    expect(await party.game()).toEqual(before);
  });

  it.each(phoneHostMoves)('refuses %s when the choice of the Phone host changes in flight', async (address, data) => {
    const kasia = await startWithPhoneHost();
    const before = await party.game();
    const body = { ...data, turnId: await turnId() };
    const readGame = KvDocument.prototype.get;
    jest.spyOn(KvDocument.prototype, 'get').mockImplementationOnce(async function (this: KvDocument<unknown>) {
      const stateBeforeTheChange = await readGame.call(this);
      await party.send('/api/host/game/settings', { phoneHost: null });

      return stateBeforeTheChange;
    });

    expect(await errorOf(await party.send(`${PHONE_HOST}/${address}`, body, kasia))).toEqual({
      status: 400,
      error: 'not-phone-host',
    });
    expect(await party.game()).toEqual({ ...before, settings: { ...before.settings, phoneHost: null } });
    expect(await switchedOffSongs()).toEqual([]);
  });
});
