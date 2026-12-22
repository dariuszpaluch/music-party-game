import type { JoinedPlayer } from '../../shared/game';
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
    const { playerId } = (await party.game()).table!.turn;
    active = joinedPlayers.find((player) => player.playerId === playerId)!;
    others = joinedPlayers.filter((player) => player !== active);
  });
  afterEach(() => party.stop());

  const turnOf = ({ table }: GameState) => table!.turn;

  it.each([
    ['select', { position: 0 }],
    ['confirm', { position: 0 }],
    ['ask', { knows: true }],
    ['answer', { position: 0 }],
    ['steal/claim', {}],
    ['steal/pass', {}],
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

    expect(await errorOf(res)).toEqual([404, 'no-player-key']);
    expect(await party.game()).toEqual(before);
  });

  it.each([
    ['select', { position: -1 }, 'position: Too small: expected number to be >=0'],
    ['confirm', { position: 'x' }, 'position: Invalid input: expected number, received string'],
    ['ask', { knows: 'yes' }, 'knows: Invalid input: expected boolean, received string'],
    ['answer', { position: 0, title: 5 }, 'title: Invalid input: expected string, received number'],
    ['steal', {}, 'position: Invalid input: expected number, received undefined'],
  ])('refuses %s with a bad body before it reads the Player key', async (address, body, error) => {
    expect(await errorOf(await party.send(`/api/player/${address}`, body, { playerKey: 'nope' }))).toEqual([
      400,
      error,
    ]);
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

    expect(await errorOf(await party.send(`/api/player/${address}`, { ...data, ...sender }, others[0]))).toEqual([
      400,
      refusal,
    ]);
    expect(await party.game()).toEqual(before);
  });

  it('gives a Steal to the owner of the Player key, not to the player in the body', async () => {
    const sender = { playerId: others[1].playerId, by: 'host' };
    await party.send('/api/player/answer', { position: 0 }, active);

    expect((await party.send('/api/player/steal/claim', sender, others[0])).status).toBe(204);
    expect(turnOf(await party.game()).thief).toMatchObject({ playerId: others[0].playerId });
    expect((await party.send('/api/player/steal', { ...sender, position: 1 }, others[0])).status).toBe(204);
    expect(turnOf(await party.game()).steals).toEqual([{ playerId: others[0].playerId, position: 1 }]);
  });

  it('counts a pass for the owner of the Player key, not for the player in the body', async () => {
    await party.send('/api/player/answer', { position: 0 }, active);

    expect((await party.send('/api/player/steal/pass', { playerId: others[1].playerId }, others[0])).status).toBe(204);
    expect(turnOf(await party.game()).passed).toEqual([others[0].playerId]);
  });

  it('takes a Move that carries no data with any JSON body', async () => {
    expect((await party.send('/api/player/skip', [], active)).status).toBe(204);
  });
});
