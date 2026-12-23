import { startedGame } from '../testing/gameFixtures';
import { errorOf, startTestParty, type TestParty } from '../testing/testParty';
import { placementIsRight } from './timeline';

const WINDOW_MS = 400;

describe('undo routes (a real window of 400 ms)', () => {
  let party: TestParty;

  beforeEach(async () => {
    party = await startTestParty({ stealMs: WINDOW_MS });
  });
  afterEach(() => party.stop());

  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  const started = async (phoneless: string[] = []) => {
    const joinedPlayers = await party.startGame({ players: ['Kasia', 'Ola', 'Tomek'], phoneless });
    const state = await party.game();
    const active = joinedPlayers.find(({ playerId }) => playerId === startedGame(state).table.turn.playerId)!;
    const timeline = state.players.find(({ id }) => id === active.playerId)!.timeline;
    const wrong = [0, 1].find(
      (position) => !placementIsRight(timeline, position, startedGame(state).table.turn.card.year),
    )!;

    return { joinedPlayers, active, others: joinedPlayers.filter((joinedPlayer) => joinedPlayer !== active), wrong };
  };

  const snapshotOf = async () => {
    const { undo, table, ...rest } = startedGame(await party.game());
    const turn = { ...table.turn, clock: table.turn.clock?.name };

    return { rest, table: { ...table, deck: undefined, turn }, undo: undo.length };
  };

  const host = async (path: string) =>
    path === 'undo'
      ? party.send('/api/host/game/undo', (await party.tvView()).undo ?? { move: 'next', depth: 1 })
      : party.send(`/api/host/game/${path}`);

  it('refuses with nothing-to-undo', async () => {
    await started();

    expect(await errorOf(await host('undo'))).toEqual({ status: 400, error: 'nothing-to-undo' });
  });

  it('Answer, steal and the reveal by the clock: four undos go back to the start', async () => {
    const { active, others, wrong } = await started(['Babcia']);
    const start = await snapshotOf();

    await party.send('/api/player/answer', { position: wrong }, active);
    const answered = await snapshotOf();
    await party.send('/api/player/steal/claim', {}, others[0]);
    await party.send('/api/player/steal', { position: wrong === 0 ? 1 : 0 }, others[0]);
    await wait(WINDOW_MS + 300);
    expect((await party.phoneView(active)).table!.turn.step).toBe('revealed');

    expect((await host('undo')).status).toBe(204);
    expect((await party.phoneView(active)).table!.turn.step).toBe('stealing');
    expect(((await party.phoneView(active)).table!.turn.steal ?? { remainingMs: 0 }).remainingMs).toBeGreaterThan(
      WINDOW_MS - 100,
    );
    await wait(WINDOW_MS + 300);
    expect((await party.phoneView(active)).table!.turn.step).toBe('revealed');

    await host('undo');
    expect((await party.phoneView(active)).table!.turn.step).toBe('stealing');
    await host('undo');
    expect((await snapshotOf()).table.turn).toMatchObject({ step: 'stealing', steals: [] });
    await host('undo');
    expect((await snapshotOf()).table.turn).toMatchObject({ step: 'stealing', thief: null });
    await host('undo');
    expect(await snapshotOf()).toEqual(start);
    expect(answered.undo).toBe(1);
    expect(await errorOf(await host('undo'))).toEqual({ status: 400, error: 'nothing-to-undo' });
  });

  it('"Next" then undo: the TV view names the move, the old song comes back', async () => {
    const { active, wrong } = await started();
    await party.send('/api/player/answer', { position: wrong }, active);
    await wait(WINDOW_MS + 300);
    const revealed = await snapshotOf();
    await host('next');
    expect((await party.tvView()).undo).toEqual({ move: 'next', player: null, depth: 3 });
    const song = startedGame(await party.game()).table.turn.card.spotifyId;

    expect((await host('undo')).status).toBe(204);

    expect(await snapshotOf()).toEqual(revealed);
    expect(startedGame(await party.game()).table.turn.card.spotifyId).not.toBe(song);
  });

  it('removing a player clears the steps and the player stays removed', async () => {
    const { active, others, wrong } = await started();
    await party.send('/api/player/answer', { position: wrong }, active);
    await wait(WINDOW_MS + 300);

    const gone = await party.remove(`/api/host/players/${others[1].playerId}`);
    expect(gone.status).toBe(204);

    expect(await errorOf(await host('undo'))).toEqual({ status: 400, error: 'nothing-to-undo' });
    expect((await party.tvView()).players.map(({ id }) => id)).not.toContain(others[1].playerId);
  });

  it('refuses a step the host did not confirm: the clock revealed meanwhile, and a double tap (stale-undo)', async () => {
    const { active, wrong } = await started();
    await party.send('/api/player/answer', { position: wrong }, active);
    const asked = (await party.tvView()).undo;
    expect(asked).toMatchObject({ move: 'answer', depth: 1 });
    await wait(WINDOW_MS + 300);

    expect(await errorOf(await party.send('/api/host/game/undo', asked))).toEqual({ status: 400, error: 'stale-undo' });
    expect((await party.phoneView(active)).table!.turn.step).toBe('revealed');

    const second = (await party.tvView()).undo;
    expect((await party.send('/api/host/game/undo', second)).status).toBe(204);
    expect(await errorOf(await party.send('/api/host/game/undo', second))).toEqual({
      status: 400,
      error: 'stale-undo',
    });
    expect((await party.tvView()).undo).toMatchObject({ move: 'answer', depth: 1 });
  });

  it('undo of the Answer stops the steal clock: no reveal and no new step after the old deadline', async () => {
    const { active, wrong } = await started();
    await party.send('/api/player/answer', { position: wrong }, active);
    await wait(WINDOW_MS - 150);

    expect((await host('undo')).status).toBe(204);
    await wait(300);

    expect((await party.phoneView(active)).table!.turn.step).toBe('placing');
    expect((await party.tvView()).undo).toBeNull();
  });
});
