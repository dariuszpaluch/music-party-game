import type { TvView } from '../../shared/game';
import { startedGame } from '../testing/gameFixtures';
import { errorOf, startTestParty, stoppedClock, type TestParty } from '../testing/testParty';
import { stealingTurnOf } from './table';
import { placementIsRight } from './timeline';

const WINDOW_MS = 10_000;

describe('steal routes', () => {
  let windowMs: number | undefined = WINDOW_MS;
  let party: TestParty;

  beforeEach(async () => {
    party = await startTestParty({ stealMs: windowMs, now: stoppedClock });
  });
  afterEach(() => party.stop());

  const started = async (phoneless: string[] = []) => {
    const joinedPlayers = await party.startGame({ players: ['Kasia', 'Ola', 'Tomek'], phoneless });
    const state = await party.game();
    const active = joinedPlayers.find(({ playerId }) => playerId === startedGame(state).table.turn.playerId)!;
    const others = joinedPlayers.filter((joinedPlayer) => joinedPlayer !== active);
    const timeline = state.players.find(({ id }) => id === active.playerId)!.timeline;
    const positions = [0, 1];
    const right = positions.filter((position) =>
      placementIsRight(timeline, position, startedGame(state).table.turn.card.year),
    );
    const wrong = positions.filter((position) => !right.includes(position));

    return { active, others, right, wrong };
  };

  it('opens the window at the Answer, takes a steal, and gives the card to the thief at the end', async () => {
    const { active, others, right, wrong } = await started(['Babcia']);
    expect(wrong.length).toBeGreaterThan(0);

    await party.send('/api/player/answer', { position: wrong[0] }, active);
    const open = await party.phoneView(others[0]);
    expect(open.table!.turn).toMatchObject({
      step: 'stealing',
      steal: { confirmedSelections: [], durationMs: WINDOW_MS },
    });
    expect(JSON.stringify(open)).not.toContain('"year"' + ':1990');

    expect(await errorOf(await party.send('/api/player/steal', { position: right[0] }, others[0]))).toEqual({
      status: 400,
      error: 'not-thief',
    });
    expect((await party.send('/api/player/steal/claim', {}, others[0])).status).toBe(204);
    expect(await errorOf(await party.send('/api/player/steal/claim', {}, others[1]))).toEqual({
      status: 400,
      error: 'steal-taken',
    });
    expect((await party.phoneView(others[1])).table!.turn).toMatchObject({
      steal: { frozen: true, thief: { playerId: others[0].playerId, selecting: true } },
      clock: { name: 'thiefSelection' },
    });
    expect((await party.send('/api/player/steal', { position: right[0] }, others[0])).status).toBe(204);
    expect(await errorOf(await party.send('/api/player/steal', { position: wrong[0] }, others[0]))).toEqual({
      status: 400,
      error: 'already-stole',
    });
    expect(await errorOf(await party.send('/api/player/steal/claim', {}, active))).toEqual({
      status: 400,
      error: 'own-turn',
    });

    await party.endDeadline();
    const revealed = await party.phoneView(others[1]);
    expect(revealed.table!.turn).toMatchObject({ step: 'revealed' });
    expect(revealed.table!.turn.reveal).toMatchObject({ outcome: 'wrong', stolenBy: others[0].playerId });
    const thief = revealed.players.find(({ id }) => id === others[0].playerId)!;
    expect(thief).toMatchObject({ tokens: 1, stats: { steals: 1 } });
    expect(thief.timeline).toHaveLength(2);
  });

  it('reveals at once when every phone passed, and a pass is final', async () => {
    const { active, others, wrong } = await started();
    await party.send('/api/player/answer', { position: wrong[0] }, active);

    expect((await party.send('/api/player/steal/pass', {}, others[0])).status).toBe(204);
    expect(await errorOf(await party.send('/api/player/steal/pass', {}, others[0]))).toEqual({
      status: 400,
      error: 'already-passed',
    });
    expect(await errorOf(await party.send('/api/player/steal/claim', {}, others[0]))).toEqual({
      status: 400,
      error: 'already-passed',
    });
    expect(await errorOf(await party.send('/api/player/steal/pass', {}, active))).toEqual({
      status: 400,
      error: 'own-turn',
    });
    const waiting = await party.phoneView(others[1]);
    expect(waiting.table!.turn).toMatchObject({
      step: 'stealing',
      steal: { passed: [others[0].playerId] },
    });

    expect((await party.send('/api/player/steal/pass', {}, others[1])).status).toBe(204);
    expect((await party.phoneView(others[1])).table!.turn).toMatchObject({ step: 'revealed' });
    expect(await errorOf(await party.send('/api/player/steal/pass', {}, others[1]))).toEqual({
      status: 400,
      error: 'not-stealing',
    });
  });

  it('shows the Steal when the thief confirms, then reveals, after the others passed during the Selection', async () => {
    const { active, others, right, wrong } = await started();
    await party.send('/api/player/answer', { position: wrong[0] }, active);

    await party.send('/api/player/steal/claim', {}, others[0]);
    expect((await party.send('/api/player/steal/pass', {}, others[1])).status).toBe(204);
    expect((await party.phoneView(others[1])).table!.turn.step).toBe('stealing');
    expect((await party.send('/api/player/steal', { position: right[0] }, others[0])).status).toBe(204);
    expect((await party.phoneView(others[1])).table!.turn).toMatchObject({
      step: 'stealing',
      steal: { confirmedSelections: [{ playerId: others[0].playerId, position: right[0] }] },
    });
    await party.endDeadline();

    const revealed = (await party.phoneView(others[1])).table!.turn;
    expect(revealed).toMatchObject({ step: 'revealed' });
    expect(revealed.reveal).toMatchObject({ stolenBy: others[0].playerId });
  });

  it('reveals after the shown Steal when the third phone did not pass', async () => {
    const { active, others, right, wrong } = await started();
    await party.send('/api/player/answer', { position: wrong[0] }, active);
    await party.send('/api/player/steal/claim', {}, others[0]);
    expect((await party.phoneView(others[1])).table!.turn.step).toBe('stealing');

    expect((await party.send('/api/player/steal', { position: right[0] }, others[0])).status).toBe(204);
    await party.endDeadline();

    expect((await party.phoneView(others[1])).table!.turn).toMatchObject({ step: 'revealed' });
  });

  it('shows the Steal of the thief before the reveal while a Phoneless player plays', async () => {
    const { active, others, right, wrong } = await started(['Babcia']);
    await party.send('/api/player/answer', { position: wrong[0] }, active);
    await party.send('/api/player/steal/claim', {}, others[0]);
    await party.send('/api/player/steal', { position: right[0] }, others[0]);

    expect((await party.phoneView(others[1])).table!.turn.step).toBe('stealing');
    await party.endDeadline();
    expect((await party.phoneView(others[1])).table!.turn.step).toBe('revealed');
  });

  it('refuses a steal outside the window and a trade by the active player inside it', async () => {
    const { active, others, wrong } = await started();
    expect(await errorOf(await party.send('/api/player/steal', { position: 0 }, others[0]))).toEqual({
      status: 400,
      error: 'not-stealing',
    });

    await party.send('/api/player/answer', { position: wrong[0] }, active);

    expect(await errorOf(await party.send('/api/player/skip', {}, active))).toEqual({
      status: 400,
      error: 'not-your-turn',
    });
    await party.send('/api/player/steal/claim', {}, others[0]);
    expect((await party.send('/api/player/steal', { position: 9 }, others[0])).status).toBe(400);
  });

  it('freezes the window on pause and ends it after the resume', async () => {
    const { active, wrong } = await started();
    await party.send('/api/player/answer', { position: wrong[0] }, active);
    await party.send('/api/host/game/pause');

    await party.passTime(WINDOW_MS + 300);
    const frozen = (await (await fetch(`${party.url}/api/host/view`)).json()) as TvView | null;
    expect((await party.phoneView(active)).table!.turn.step).toBe('stealing');
    expect(frozen).not.toBeNull();

    await party.send('/api/host/game/resume');
    await party.endDeadline();
    expect((await party.phoneView(active)).table!.turn.step).toBe('revealed');
  });

  describe('with the window from the settings', () => {
    beforeAll(() => {
      windowMs = undefined;
    });
    afterAll(() => {
      windowMs = WINDOW_MS;
    });

    it('opens the window with the time set before the Answer and keeps it when the host changes it', async () => {
      const { active, others, wrong } = await started();
      await party.send('/api/host/game/settings', { times: { steal: 15 } });
      await party.send('/api/player/answer', { position: wrong[0] }, active);
      const before = stealingTurnOf(startedGame(await party.game()).table);
      expect(before).toMatchObject({ step: 'stealing', stealWindow: { ms: 15_000 } });

      expect((await party.send('/api/host/game/settings', { times: { steal: 60 } })).status).toBe(204);
      expect(startedGame(await party.game()).table.turn).toMatchObject({
        stealWindow: { ms: 15_000, endsAt: before.stealWindow.endsAt },
      });
      expect((await party.phoneView(others[0])).table!.turn.steal).toMatchObject({ durationMs: 15_000 });
    });
  });
});
