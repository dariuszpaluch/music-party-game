import { MAX_TOKENS, STEAL_MS, STEAL_SHOWN_MS, TRADE_COST, type PlayerView } from '../../shared/game';
import { card, join, lobby, refusal, runningGame, withPlayer } from '../testing/gameFixtures';
import { finishClocks, settleGame } from './clock';
import { setPaused } from './hostActions';
import { playMove } from './move';
import { Refusal } from './refusal';
import { removePlayer } from './removal';
import { trade } from './spend';
import { gameSchema, type GameState, type Player, type PlayingGame, type StartedGame } from './state';
import { claimSteal, endSteal, finishSteal, passSteal, steal as thiefConfirms, thiefTimeout } from './steal';
import { withTurn, playingGame, stealingTurnOf } from './table';
import { recordUndo, undoLast } from './undo';
import { tvView, playerView } from './views';

const NOW = 1_000_000;

const DECK = [card(1, 1980), card(2, 1970), card(3, 2000), card(4, 1990), card(5, 1960), card(6, 2010)];

const playing = (): PlayingGame => runningGame(lobby('Kasia', 'Ola', 'Tomek'), DECK);

const window = (position: number, state = playing(), answer = { title: '', artist: '' }): PlayingGame =>
  playingGame(playMove(state, { kind: 'answer', playerId: 'p2', position, answer, by: 'player' }, NOW));

const offline = (): PlayingGame => withPlayer(playing(), 'p1', { phone: false });

const playerOf = (state: GameState, id: string): Player => state.players.find((player) => player.id === id)!;
const turnOf = (state: StartedGame) => state.table.turn;
const settledStep = (state: GameState): string | undefined => settleGame(state, NOW).table?.turn.step;

const claim = (state: PlayingGame, playerId: string, at = NOW + 1_000): PlayingGame =>
  settleGame(claimSteal(state, playerId, at), at);

const steal = (state: PlayingGame, playerId: string, position: number, at = NOW + 1_000): PlayingGame =>
  settleGame(thiefConfirms(claim(state, playerId, at), playerId, position, at), at);

const end = (state: PlayingGame): PlayingGame => finishSteal(state, NOW + STEAL_MS);

describe('the steal window', () => {
  it('opens at the Answer with a 10 s deadline', () => {
    const open = window(1);

    expect(STEAL_MS).toBe(10_000);
    expect(turnOf(open)).toMatchObject({
      step: 'stealing',
      position: 1,
      stealWindow: { endsAt: NOW + 10_000, ms: 10_000 },
      steals: [],
    });
  });

  it('reveals at once when nobody can steal (no token)', () => {
    const noTokens = withPlayer(withPlayer(playing(), 'p1', { tokens: 0 }), 'p3', { tokens: 0 });

    expect(turnOf(window(1, noTokens)).step).toBe('revealed');
    const phoneless = withPlayer(withPlayer(playing(), 'p1', { tokens: 0 }), 'p3', { phone: false });
    expect(turnOf(window(1, phoneless)).step).toBe('stealing');
    const alone = withPlayer(withPlayer(playing(), 'p1', { tokens: 0 }), 'p3', { tokens: 0 });
    expect(turnOf(window(0, alone))).toMatchObject({ step: 'revealed', outcome: 'wrong' });
  });

  describe('in a Tie-break of p1 and p2, where p3 has a Token', () => {
    const tieBreak = (tokens: number): PlayingGame => {
      const state = withPlayer(playing(), 'p1', { tokens });

      return { ...state, table: { ...state.table, tieBreak: ['p1', 'p2'] } };
    };

    it('reveals at once when the other tied player has no Token', () => {
      expect(turnOf(window(1, tieBreak(0))).step).toBe('revealed');
    });

    it('lets only the other tied player steal, and ends at the pass of that player', () => {
      const open = window(1, tieBreak(1));

      expect(refusal(() => claimSteal(open, 'p3', NOW))).toBe('already-passed');
      expect(refusal(() => passSteal(open, 'p3', NOW))).toBe('already-passed');
      expect(turnOf(claimSteal(open, 'p1', NOW))).toMatchObject({ thief: { playerId: 'p1' } });
      expect(settledStep(playMove(open, { kind: 'pass', playerId: 'p1' }, NOW))).toBe('revealed');
    });

    it('saves only real passes, and the views show the others as passed', () => {
      const open = window(1, tieBreak(1));

      expect(turnOf(open)).toMatchObject({ passed: [] });
      expect(tvView(open).table?.turn.steal?.passed).toEqual(['p3']);
      expect((playerView(open, 'p1') as PlayerView).table?.turn.steal?.passed).toEqual(['p3']);
    });

    it('does not let a player who joins in the window steal or keep it open', () => {
      const joined = playingGame(join(window(1, tieBreak(1)), 'Ala', 4));

      expect(refusal(() => claimSteal(joined, 'p4', NOW))).toBe('already-passed');
      expect(refusal(() => passSteal(joined, 'p4', NOW))).toBe('already-passed');
      expect(tvView(joined).table?.turn.steal?.passed).toEqual(['p3', 'p4']);
      expect(settledStep(joined)).toBe('stealing');
      expect(settledStep(passSteal(joined, 'p1', NOW))).toBe('revealed');
    });

    it('ends when the other tied player is removed: nobody outside the Tie-break may steal then', () => {
      expect(settledStep(removePlayer(window(1, tieBreak(1)), 'p1'))).toBe('revealed');
    });

    it('loads and plays on a game that was saved with the others in the list of passes', () => {
      const open = window(1, tieBreak(1));
      const old = withTurn(open, { ...stealingTurnOf(open.table), passed: ['p3'] });
      const loaded = playingGame(gameSchema.parse(JSON.parse(JSON.stringify(old))));

      expect(settledStep(loaded)).toBe('stealing');
      expect(tvView(loaded).table?.turn.steal?.passed).toEqual(['p3']);
      expect(refusal(() => claimSteal(loaded, 'p3', NOW))).toBe('already-passed');
      expect(settledStep(passSteal(loaded, 'p1', NOW))).toBe('revealed');
    });
  });

  it('does not reveal before the deadline, and reveals after it', () => {
    const open = window(1);

    expect(finishSteal(open, NOW + STEAL_MS - 1)).toBe(open);
    expect(turnOf(finishSteal(open, NOW + STEAL_MS)).step).toBe('revealed');
  });

  it('freezes on pause and gets a new deadline on resume', () => {
    const paused = setPaused(window(1), true, NOW + 4_000);

    expect(turnOf(paused)).toMatchObject({ stealWindow: { endsAt: null, leftMs: 6_000 } });
    expect(finishSteal(paused, NOW + 999_999)).toBe(paused);
    const resumed = setPaused(paused, false, NOW + 50_000);
    expect(turnOf(resumed)).toMatchObject({ stealWindow: { endsAt: NOW + 56_000, leftMs: null } });
  });
});

describe('steal', () => {
  it('pays the token at once and records the position', () => {
    const stolen = steal(window(1), 'p3', 0);

    expect(playerOf(stolen, 'p3').tokens).toBe(1);
    expect(turnOf(stolen)).toMatchObject({ steals: [{ playerId: 'p3', position: 0 }] });
  });

  it('lets a player with a Turn skip steal', () => {
    const state = window(1);
    const joined = { ...playerOf(state, 'p1'), id: 'p9', playerKey: 'k9' };
    const withTurnSkip: PlayingGame = {
      ...state,
      players: [...state.players, joined],
      table: { ...state.table, turnSkip: ['p9'] },
    };

    expect(turnOf(steal(withTurnSkip, 'p9', 0))).toMatchObject({ steals: [{ playerId: 'p9', position: 0 }] });
  });

  it('refuses with a clear code', () => {
    const open = window(1);
    expect(refusal(() => steal(open, 'p3', 1))).toBe('position-taken');
    expect(refusal(() => claim(claim(open, 'p3'), 'p1'))).toBe('steal-taken');
    expect(refusal(() => thiefConfirms(steal(window(1, offline()), 'p3', 0), 'p3', 0, NOW + 2_000))).toBe(
      'already-stole',
    );
    expect(refusal(() => thiefConfirms(claim(open, 'p3'), 'p1', 0, NOW + 2_000))).toBe('not-thief');
    expect(refusal(() => thiefConfirms(open, 'p3', 0, NOW + 2_000))).toBe('not-thief');
    expect(refusal(() => steal(withPlayer(open, 'p3', { tokens: 0 }), 'p3', 0))).toBe('no-tokens');
    expect(refusal(() => steal(open, 'p3', 5))).toBe('bad-position');
    expect(refusal(() => steal(setPaused(open, true, NOW), 'p3', 0))).toBe('paused');
  });

  it('refuses a Position between two Cards of the same year and takes the ones around them', () => {
    const sameYear = withPlayer(playing(), 'p2', { timeline: [card(7, 1988), card(8, 1988), card(9, 2008)] });
    const open = window(3, sameYear);

    expect(refusal(() => steal(open, 'p3', 1))).toBe('bad-position');
    expect([0, 2].map((position) => turnOf(steal(open, 'p3', position)))).toMatchObject([
      { steals: [{ playerId: 'p3', position: 0 }] },
      { steals: [{ playerId: 'p3', position: 2 }] },
    ]);
  });

  it('refuses a trade by the active player, but not by others', () => {
    const open = window(1);
    const rich = withPlayer(withPlayer(open, 'p2', { tokens: 3 }), 'p3', { tokens: 3 });

    expect(refusal(() => trade(rich, 'p2'))).toBe('not-revealed');
    expect(playerOf(trade(rich, 'p3'), 'p3').timeline).toHaveLength(2);
  });
});

describe('the reveal with steals', () => {
  it('keeps the card for the active player who was right; thieves still lose the token', () => {
    const revealed = end(steal(window(1), 'p3', 0));

    expect(turnOf(revealed)).toMatchObject({ outcome: 'right', stolenBy: null });
    expect(playerOf(revealed, 'p2').timeline.map((c) => c.year)).toEqual([1980, 1990]);
    expect(playerOf(revealed, 'p3')).toMatchObject({ tokens: 1, stats: { steals: 0 } });
    expect(playerOf(revealed, 'p3').timeline).toHaveLength(1);
  });

  it('keeps the card for the active player when both positions are right, around a card of the same year', () => {
    const sameYear = withPlayer(playing(), 'p2', { timeline: [card(7, 1990)] });
    const revealed = end(steal(window(0, sameYear), 'p3', 1));

    expect(turnOf(revealed)).toMatchObject({ outcome: 'right', stolenBy: null });
    expect(playerOf(revealed, 'p2').timeline).toEqual([card(4, 1990), card(7, 1990)]);
    expect(playerOf(revealed, 'p3').timeline).toEqual(playerOf(sameYear, 'p3').timeline);
    expect(playerOf(revealed, 'p3').stats.steals).toBe(0);
  });

  it('gives the card to a thief with a right position when the active player was wrong', () => {
    const revealed = end(steal(window(0), 'p3', 1));

    expect(turnOf(revealed)).toMatchObject({ outcome: 'wrong', stolenBy: 'p3' });
    expect(playerOf(revealed, 'p3').timeline.map((c) => c.year)).toEqual([1970, 1990]);
    expect(playerOf(revealed, 'p3')).toMatchObject({ tokens: 1, stats: { steals: 1 } });
    expect(playerOf(revealed, 'p2').timeline).toHaveLength(1);
    expect(revealed.table.droppedCards).toEqual([]);
  });

  it('drops the card when the active player and every thief were wrong', () => {
    const longer = withPlayer(playing(), 'p2', { timeline: [card(1, 1970), card(7, 1975), card(8, 2000)] });
    const revealed = end(steal(window(0, longer), 'p3', 3));

    expect(turnOf(revealed)).toMatchObject({ outcome: 'wrong', stolenBy: null });
    expect(revealed.table.droppedCards).toEqual([card(4, 1990)]);
    expect(playerOf(revealed, 'p3').tokens).toBe(1);
    expect(playerOf(revealed, 'p3').stats.steals).toBe(0);
  });

  it('counts a same-year neighbour as a right position for a thief', () => {
    const longer = withPlayer(playing(), 'p2', { timeline: [card(1, 1970), card(7, 1990), card(8, 2000)] });
    const revealed = end(steal(window(0, longer), 'p3', 1));

    expect(turnOf(revealed)).toMatchObject({ stolenBy: 'p3' });
  });

  it('keeps the title/artist token that the active player got', () => {
    const revealed = end(steal(window(0, playing(), { title: 'Song 4', artist: 'Artist 4' }), 'p3', 1));

    expect(playerOf(revealed, 'p2').tokens).toBe(3);
  });
});

describe('the window and other changes', () => {
  it('refunds the tokens and starts the next turn when the active player is removed', () => {
    const after = playingGame(removePlayer(steal(window(1, offline()), 'p3', 0), 'p2'));

    expect(playerOf(after, 'p3').tokens).toBe(2);
    expect(turnOf(after)).toMatchObject({ step: 'placing', playerId: 'p3' });
    expect(after.table.droppedCards).toContainEqual(card(4, 1990));
  });

  it('keeps a refunded thief at the maximum of tokens', () => {
    const full = withPlayer(steal(window(1, offline()), 'p3', 0), 'p3', { tokens: MAX_TOKENS });

    expect(playerOf(removePlayer(full, 'p2'), 'p3').tokens).toBe(5);
  });

  it('does not refund the thieves when the active player is removed after the reveal', () => {
    const revealed = end(steal(window(1), 'p3', 0));
    const after = removePlayer(revealed, 'p2');

    expect(playerOf(after, 'p3').tokens).toBe(1);
  });

  it('ignores the Confirmed selection of a thief who was removed', () => {
    const after = end(playingGame(removePlayer(steal(window(0, offline()), 'p3', 1), 'p3')));

    expect(turnOf(after)).toMatchObject({ outcome: 'wrong', stolenBy: null });
    expect(after.table.droppedCards).toContainEqual(card(4, 1990));
  });

  it('shows the Confirmed selections and the time left, and nothing of the song', () => {
    const open = steal(window(0, offline()), 'p3', 1);
    const view = playerView(open, 'p1', { nowMs: NOW + 3_000 });

    expect(tvView(open, NOW + 3_000).table!.turn.steal).toEqual({
      remainingMs: 3_000,
      frozen: false,
      durationMs: STEAL_SHOWN_MS,
      confirmedSelections: [{ playerId: 'p3', position: 1 }],
      thief: { playerId: 'p3', selecting: false, selection: null },
      passed: [],
    });

    for (const shown of [tvView(open), view]) {
      expect(JSON.stringify(shown)).not.toContain('song-4');
      expect(JSON.stringify(shown)).not.toContain('Song 4');
    }

    const frozen = tvView(setPaused(open, true, NOW + 4_000), NOW + 99_000).table!.turn.steal;
    expect(frozen).toMatchObject({ remainingMs: 2_000, frozen: true });
  });

  it('keeps the token that a thief paid before the Confirmed selection when the active player is removed', () => {
    const after = removePlayer(claim(window(1), 'p3'), 'p2');

    expect(playerOf(after, 'p3').tokens).toBe(2);
  });

  it('names the thief whose time ran out in the reveal, and no thief who confirmed', () => {
    const timedOut = end(thiefTimeout(claim(window(0, offline()), 'p3'), NOW));

    expect(tvView(timedOut).table!.turn.reveal).toMatchObject({ steals: [], stolenBy: null, timedOutThief: 'p3' });
    expect(tvView(end(steal(window(0), 'p3', 1))).table!.turn.reveal).toMatchObject({ timedOutThief: null });
  });

  it('lists the Confirmed selections in the reveal', () => {
    const revealed = end(steal(window(0), 'p3', 1));

    expect(tvView(revealed).table!.turn.reveal).toMatchObject({
      stolenBy: 'p3',
      steals: [{ playerId: 'p3', position: 1 }],
    });
  });
});

describe('"Kradnę!": the steal that stops the clock', () => {
  const T = NOW + 4_000;
  const thief = (): PlayingGame => claim(window(0, offline()), 'p3', T);

  it('freezes the steal clock, starts the thief clock and pays the token', () => {
    const state = thief();

    expect(turnOf(state)).toMatchObject({
      thief: { playerId: 'p3', selecting: true },
      stealWindow: { endsAt: null, leftMs: 6_000 },
      clock: { name: 'thiefSelection', endsAt: T + 10_000, ms: 10_000 },
    });
    expect(playerOf(state, 'p3').tokens).toBe(1);
    const shown = tvView(state, T + 1_000).table!.turn;
    expect(shown.steal).toMatchObject({ frozen: true, remainingMs: 6_000, thief: { playerId: 'p3', selecting: true } });
    expect(shown.clock).toMatchObject({ name: 'thiefSelection', remainingMs: 9_000 });
    expect(finishClocks(state, T + 9_999)).toBeNull();
  });

  it('lets only the first player steal in the window', () => {
    expect(refusal(() => claim(thief(), 'p1', T + 1))).toBe('steal-taken');
    expect(refusal(() => claim(withPlayer(window(0), 'p1', { tokens: 0 }), 'p1'))).toBe('no-tokens');
  });

  it('a Confirmed selection keeps the paid token, records the position and shows it for 5 s', () => {
    const after = settleGame(thiefConfirms(thief(), 'p3', 1, T + 3_000), T + 3_000);

    expect(turnOf(after)).toMatchObject({
      steals: [{ playerId: 'p3', position: 1 }],
      thief: { playerId: 'p3', selecting: false },
      stealWindow: { endsAt: T + 3_000 + STEAL_SHOWN_MS, leftMs: null },
      clock: null,
    });
    expect(playerOf(after, 'p3').tokens).toBe(1);
    expect(refusal(() => claim(after, 'p1', T + 4_000))).toBe('steal-taken');
    expect(refusal(() => thiefConfirms(after, 'p3', 0, T + 4_000))).toBe('already-stole');
    expect(finishClocks(after, T + 3_000 + STEAL_SHOWN_MS - 1)).toBeNull();
    expect(turnOf(finishClocks(after, T + 3_000 + STEAL_SHOWN_MS)!.state).step).toBe('revealed');
  });

  it('refuses a Confirmed selection after the thief clock, before the ClockTimer fires', () => {
    expect(refusal(() => thiefConfirms(thief(), 'p3', 1, T + 10_000))).toBe('time-over');
  });

  it('a timeout takes the token for good and runs the steal clock on', () => {
    const due = finishClocks(thief(), T + 10_000)!;
    const after = settleGame(playingGame(due.state), T + 10_000);

    expect(playMove(thief(), { kind: 'clock-end' }, T + 10_000).undo.at(-1)).toMatchObject({ move: 'steal' });
    expect(turnOf(after)).toMatchObject({
      steals: [],
      thief: { playerId: 'p3', selecting: false },
      stealWindow: { endsAt: T + 10_000 + 6_000 },
      clock: null,
    });
    expect(playerOf(after, 'p3').tokens).toBe(1);
    expect(refusal(() => claim(after, 'p1', T + 11_000))).toBe('steal-taken');
    expect(refusal(() => thiefConfirms(after, 'p3', 1, T + 11_000))).toBe('time-over');
  });

  it('pause keeps the frozen steal clock and the thief clock time, and resume runs the thief clock on', () => {
    const paused = setPaused(thief(), true, T + 2_000);

    expect(turnOf(paused)).toMatchObject({
      stealWindow: { endsAt: null, leftMs: 6_000 },
      clock: { endsAt: null, leftMs: 8_000 },
    });
    expect(finishClocks(paused, T + 999_999)).toBeNull();
    expect(refusal(() => thiefConfirms(paused, 'p3', 1, T + 3_000))).toBe('paused');
    const resumed = setPaused(paused, false, T + 50_000);
    expect(turnOf(resumed)).toMatchObject({
      stealWindow: { endsAt: null, leftMs: 6_000 },
      clock: { endsAt: T + 58_000 },
    });
  });

  it('undo of "Kradnę!", of the Confirmed selection and of the timeout restores the earlier state', () => {
    const open = window(0);
    const claimed = recordUndo(open, 'steal', 'p3', claim(open, 'p3', T));
    const back = undoLast(claimed, T + 1_000);
    expect(playerOf(back, 'p3').tokens).toBe(2);
    expect(turnOf(back)).toMatchObject({ thief: null, clock: null, stealWindow: { endsAt: T + 1_000 + STEAL_MS } });

    const confirmed = recordUndo(
      claimed,
      'steal',
      'p3',
      settleGame(thiefConfirms(claimed, 'p3', 1, T + 1_000), T + 1_000),
    );
    const unconfirmed = settleGame(undoLast(confirmed, T + 2_000), T + 2_000);
    expect(turnOf(unconfirmed)).toMatchObject({
      steals: [],
      thief: { playerId: 'p3', selecting: true },
      stealWindow: { endsAt: null, leftMs: 6_000 },
      clock: { name: 'thiefSelection', endsAt: T + 2_000 + 10_000 },
    });

    const timedOut = playMove(claimed, { kind: 'clock-end' }, T + 10_000);
    const retried = settleGame(undoLast(timedOut, T + 11_000), T + 11_000);
    expect(turnOf(retried)).toMatchObject({ thief: { selecting: true }, clock: { name: 'thiefSelection' } });
  });
});

describe('a tap of the Thief', () => {
  const T = NOW + 4_000;
  const claimed = (): PlayingGame => claim(window(0, offline()), 'p3', T);
  const tap = (state: GameState, position: number, playerId = 'p3', at = T + 1_000): PlayingGame =>
    playingGame(playMove(state, { kind: 'select-steal', playerId, position }, at));

  it('keeps the last tapped Position and changes nothing else: no undo step, no Steal, no token, no clock', () => {
    const before = claimed();
    const tapped = tap(tap(before, 1), 1);

    const turn = stealingTurnOf(before.table);
    expect(turn.thief).toEqual({ playerId: 'p3', selecting: true, selection: null });
    expect(tapped).toEqual(withTurn(before, { ...turn, thief: { playerId: 'p3', selecting: true, selection: 1 } }));
  });

  const longTimeline = { timeline: [card(7, 1970), card(8, 1988), card(9, 1988)] };

  it.each<[string, () => GameState, number, string, number, string]>([
    ['with no game', () => lobby('Kasia'), 1, 'p3', T, 'not-playing'],
    ['in a pause', () => setPaused(claimed(), true, T), 1, 'p3', T, 'paused'],
    ['before the window', playing, 1, 'p3', T, 'not-stealing'],
    ['after the Reveal', () => endSteal(window(0)), 1, 'p3', T, 'not-stealing'],
    ['with no Thief', () => window(0), 1, 'p3', T, 'not-thief'],
    ['for another player', claimed, 1, 'p1', T, 'not-thief'],
    ['for the active player', claimed, 1, 'p2', T, 'not-thief'],
    ['after the Confirmed selection', () => thiefConfirms(claimed(), 'p3', 1, T), 1, 'p3', T, 'already-stole'],
    ['after the timeout', () => thiefTimeout(claimed(), T), 1, 'p3', T, 'time-over'],
    ['after the deadline, before the ClockTimer fires', claimed, 1, 'p3', T + 10_000, 'time-over'],
    ['outside the Timeline', claimed, 2, 'p3', T, 'bad-position'],
    ['between two Cards of the same year', () => withPlayer(claimed(), 'p2', longTimeline), 2, 'p3', T, 'bad-position'],
    ['on the Position of the active player', claimed, 0, 'p3', T, 'position-taken'],
  ])('is refused %s, as a Steal is', (_case, state, position, playerId, at, code) => {
    expect(refusal(() => tap(state(), position, playerId, at))).toBe(code);
    expect(refusal(() => thiefConfirms(playingGame(state()), playerId, position, at))).toBe(code);
  });

  const runOut = (state: PlayingGame): PlayingGame =>
    playingGame(settleGame(playMove(state, { kind: 'clock-end' }, T + 10_000), T + 10_000));

  it('becomes the Confirmed selection when the time runs out, and the TV shows it for its full time', () => {
    const after = runOut(tap(claimed(), 1));

    expect(turnOf(after)).toMatchObject({
      steals: [{ playerId: 'p3', position: 1 }],
      thief: { selecting: false, selection: null },
      stealWindow: { endsAt: T + 10_000 + STEAL_SHOWN_MS },
      clock: null,
    });
    expect(playerOf(after, 'p3').tokens).toBe(1);
    expect(after.undo.at(-1)).toMatchObject({ move: 'steal', player: playerOf(after, 'p3').name });
  });

  it('comes back with an Undo of the timeout', () => {
    expect(turnOf(undoLast(runOut(tap(claimed(), 1)), T + 11_000))).toMatchObject({
      steals: [],
      thief: { selecting: true, selection: 1 },
    });
  });

  it('is no Steal when the host removed the Thief before the time ran out', () => {
    const after = runOut(playingGame(removePlayer(tap(claimed(), 1), 'p3')));

    expect(turnOf(after)).toMatchObject({ step: 'stealing', steals: [], thief: { selecting: false, selection: null } });
  });

  it('gives way to the Confirmed selection, which has its own Position, and comes back with an Undo', () => {
    const long = withPlayer(claimed(), 'p2', longTimeline);
    const confirmed = playingGame(
      playMove(tap(long, 1), { kind: 'steal', by: 'player', playerId: 'p3', position: 3 }, T + 2_000),
    );

    expect(turnOf(confirmed)).toMatchObject({
      steals: [{ playerId: 'p3', position: 3 }],
      thief: { selecting: false, selection: null },
    });
    expect(turnOf(undoLast(confirmed, T + 3_000))).toMatchObject({
      steals: [],
      thief: { selecting: true, selection: 1 },
    });
  });
});

describe('the check of the Steal window after a change', () => {
  const oneLeft = (): PlayingGame => withPlayer(window(1), 'p1', { tokens: 0 });
  const removedInPause = (): GameState => removePlayer(setPaused(oneLeft(), true, NOW), 'p3');

  it.each<[string, () => GameState, string]>([
    ['the last pass', () => passSteal(oneLeft(), 'p3', NOW), 'revealed'],
    [
      'a Trade that leaves no Token',
      () => trade(withPlayer(oneLeft(), 'p3', { tokens: TRADE_COST }), 'p3'),
      'revealed',
    ],
    ['the Confirmed selection of the Thief', () => thiefConfirms(claim(window(1), 'p3'), 'p3', 0, NOW), 'stealing'],
    ['the timeout of the Thief', () => thiefTimeout(claim(window(1), 'p3'), NOW), 'revealed'],
    ['the removal of the last player who can steal', () => removePlayer(oneLeft(), 'p3'), 'revealed'],
    ['the resume after a removal in the Pause', () => setPaused(playingGame(removedInPause()), false, NOW), 'revealed'],
    ['a removal in the Pause', removedInPause, 'stealing'],
    ['a Pause', () => setPaused(oneLeft(), true, NOW), 'stealing'],
    ['a resume with a player who can steal', () => setPaused(setPaused(oneLeft(), true, NOW), false, NOW), 'stealing'],
  ])('after %s', (_change, change, step) => {
    expect(settledStep(change())).toBe(step);
  });

  it('gives the Reveal its Clock', () => {
    const placing = withPlayer(playing(), 'p1', { tokens: 0 });
    const confirmed = playMove(placing, { kind: 'confirm', playerId: 'p2', position: 1, by: 'player' }, NOW);
    const open = playMove(confirmed, { kind: 'ask', playerId: 'p2', knows: false }, NOW);
    const after = settleGame(playMove(open, { kind: 'pass', playerId: 'p3' }, NOW), NOW);

    expect(turnOf(playingGame(after))).toMatchObject({ step: 'revealed', clock: { name: 'autoAdvance' } });
  });
});

describe('endSteal', () => {
  it('reveals the open window now, and refuses outside it or while a thief selects', () => {
    const open = window(1);

    expect(turnOf(endSteal(open)).step).toBe('revealed');
    expect(() => endSteal(playing())).toThrow(Refusal);
    expect(() => endSteal(claimSteal(open, 'p1', NOW))).toThrow(Refusal);
  });
});

describe.each([
  ['a Steal', claimSteal],
  ['a pass', passSteal],
])('the open Steal window for %s', (_move, play) => {
  const CLOSED = NOW + STEAL_MS;

  it.each<[string, () => GameState, string, number, string]>([
    ['with no game', () => lobby('Kasia'), 'p1', NOW, 'not-playing'],
    ['while paused, also before the window', () => setPaused(playing(), true, NOW), 'p2', NOW, 'paused'],
    ['before the window', playing, 'p3', NOW, 'not-stealing'],
    ['after the deadline', () => window(1), 'p3', CLOSED, 'not-stealing'],
    ['for the active player after the deadline', () => window(1), 'p2', CLOSED, 'not-stealing'],
    ['for an unknown player after the deadline', () => window(1), 'nobody', CLOSED, 'not-stealing'],
    ['after the reveal', () => end(window(1)), 'p3', NOW, 'not-stealing'],
    ['for the active player', () => window(1), 'p2', NOW, 'own-turn'],
    ['for an unknown player', () => window(1), 'nobody', NOW, 'no-player'],
  ])('is refused %s', (_case, state, playerId, nowMs, code) => {
    expect(refusal(() => play(playingGame(state()), playerId, nowMs))).toBe(code);
  });

  it('is open for another player until the deadline', () => {
    expect(() => play(window(1), 'p3', CLOSED - 1)).not.toThrow();
  });
});

describe('passSteal ("Nie kradnę")', () => {
  const pass = (state: PlayingGame, playerId: string, at = NOW + 1_000): PlayingGame =>
    recordUndo(state, 'pass', playerId, passSteal(state, playerId, at));

  it('records the pass in the window and the views show it', () => {
    const passed = pass(window(1), 'p3');

    expect(turnOf(passed)).toMatchObject({ step: 'stealing', passed: ['p3'] });
    expect(tvView(passed).table?.turn.steal?.passed).toEqual(['p3']);
    expect((playerView(passed, 'p1') as PlayerView).table?.turn.steal?.passed).toEqual(['p3']);
  });

  it('is refused twice, after the own claim and with no token', () => {
    const open = window(1);

    expect(refusal(() => passSteal(passSteal(open, 'p3', NOW), 'p3', NOW))).toBe('already-passed');
    expect(refusal(() => passSteal(claimSteal(open, 'p3', NOW), 'p3', NOW))).toBe('already-stole');
    expect(refusal(() => passSteal(withPlayer(open, 'p3', { tokens: 0 }), 'p3', NOW))).toBe('no-tokens');
  });

  it('is final: a later "Kradnę!" of the same player is refused', () => {
    const passed = passSteal(window(1), 'p3', NOW);

    expect(refusal(() => claimSteal(passed, 'p3', NOW + 1))).toBe('already-passed');
    expect(turnOf(claimSteal(passed, 'p1', NOW + 1))).toMatchObject({ thief: { playerId: 'p1' } });
  });

  it('ends the window at once when every other player passed or has no token', () => {
    const open = window(1);
    const one = passSteal(open, 'p3', NOW);

    expect(settledStep(one)).toBe('stealing');
    expect(settledStep(passSteal(one, 'p1', NOW))).toBe('revealed');
    expect(settledStep(passSteal(withPlayer(open, 'p1', { tokens: 0 }), 'p3', NOW))).toBe('revealed');
  });

  it('keeps the window open for a Phoneless player with a token, and ends it when that player has none', () => {
    const lastPass = (state: PlayingGame): PlayingGame =>
      playingGame(settleGame(playMove(state, { kind: 'pass', playerId: 'p3' }, NOW), NOW));
    const withToken = lastPass(window(1, offline()));

    expect(turnOf(withToken)).toMatchObject({
      step: 'stealing',
      stealWindow: { endsAt: NOW + STEAL_MS },
    });
    expect(turnOf(end(withToken)).step).toBe('revealed');
    expect(turnOf(lastPass(window(1, withPlayer(offline(), 'p1', { tokens: 0 })))).step).toBe('revealed');
  });

  it('does not open when the only other players have no token, also a Phoneless player', () => {
    const noTokens = withPlayer(withPlayer(offline(), 'p1', { tokens: 0 }), 'p3', { tokens: 0 });

    expect(turnOf(window(1, noTokens)).step).toBe('revealed');
  });

  it('keeps the window open after a Thief is done while a Phoneless player with no token sits at the table', () => {
    const claimed = claim(window(1, withPlayer(offline(), 'p1', { tokens: 0 })), 'p3');

    expect(settledStep(thiefTimeout(claimed, NOW + 3_000))).toBe('stealing');
  });

  it('does not end the window while a thief selects, although everybody else passed', () => {
    const claimed = claim(window(1), 'p3');
    const passed = passSteal(claimed, 'p1', NOW + 2_000);

    expect(settledStep(passed)).toBe('stealing');
  });

  it('ends the window after the time-out of the thief although another player did not pass (one thief per window)', () => {
    expect(settledStep(thiefTimeout(claim(window(1), 'p3'), NOW + 3_000))).toBe('revealed');
  });

  it.each<[string, () => PlayingGame]>([
    ['nobody else passed', () => window(1)],
    ['everybody else passed', () => passSteal(window(1), 'p1', NOW)],
    ['a Phoneless player has a Token', () => window(1, offline())],
    ['a Phoneless player has no Token', () => window(1, withPlayer(offline(), 'p1', { tokens: 0 }))],
  ])('shows the Confirmed selection for exactly 5 s: %s', (_case, open) => {
    const confirmed = settleGame(thiefConfirms(claim(open(), 'p3'), 'p3', 0, NOW + 3_000), NOW + 3_000);
    const endsAt = NOW + 3_000 + STEAL_SHOWN_MS;

    expect(turnOf(confirmed)).toMatchObject({ step: 'stealing', stealWindow: { endsAt } });
    expect(finishClocks(confirmed, endsAt - 1)).toBeNull();
    expect(turnOf(finishClocks(confirmed, endsAt)!.state).step).toBe('revealed');
  });

  it('stops the 5 s in a Pause and gives the rest of them after it', () => {
    const paused = setPaused(steal(window(1), 'p3', 0, NOW), true, NOW + 2_000);

    expect(settledStep(paused)).toBe('stealing');
    expect(finishClocks(paused, NOW + 99_000)).toBeNull();
    expect(turnOf(setPaused(paused, false, NOW + 50_000))).toMatchObject({
      step: 'stealing',
      stealWindow: { endsAt: NOW + 53_000 },
    });
  });

  it('reveals at once when the thief time runs out and everybody else passed meanwhile', () => {
    const passed = passSteal(claim(window(1), 'p3'), 'p1', NOW + 2_000);

    expect(settledStep(thiefTimeout(passed, NOW + 3_000))).toBe('revealed');
  });

  it('reveals at once when the thief clock ends and everybody else passed (one undo step)', () => {
    const passed = passSteal(claim(window(1), 'p3'), 'p1', NOW + 2_000);
    const endsAt = turnOf(passed).clock!.endsAt!;
    const done = finishClocks(passed, endsAt)!;

    expect(playMove(passed, { kind: 'clock-end' }, endsAt).undo.at(-1)).toMatchObject({ move: 'steal' });
    expect(settledStep(done.state)).toBe('revealed');
  });

  it('still shows the Steal when the host removes the Phoneless thief after the Confirmed selection', () => {
    const phonelessThief = window(1, withPlayer(playing(), 'p3', { phone: false }));
    const confirmed = steal(phonelessThief, 'p3', 0);

    expect(turnOf(confirmed).step).toBe('stealing');
    const removed = playingGame(removePlayer(confirmed, 'p3'));

    expect(settledStep(removed)).toBe('stealing');
    expect(turnOf(finishClocks(removed, NOW + 1_000 + STEAL_SHOWN_MS)!.state).step).toBe('revealed');
  });

  it('keeps the window open after the time-out of the thief while a Phoneless player has a token', () => {
    expect(settledStep(thiefTimeout(claim(window(1, offline()), 'p3'), NOW + 3_000))).toBe('stealing');
  });

  it('ends the window with the same reveal as the normal end', () => {
    const passed = passSteal(passSteal(window(1), 'p3', NOW), 'p1', NOW);

    expect(turnOf(endSteal(passed))).toMatchObject({ step: 'revealed', outcome: 'right' });
  });

  it('undo of the pass that ended the window brings the window back, not yet passed by that player', () => {
    const one = passSteal(window(1), 'p3', NOW);
    const ended = recordUndo(one, 'pass', 'p1', endSteal(passSteal(one, 'p1', NOW)));
    const back = undoLast(ended, NOW + 2_000);

    expect(turnOf(back)).toMatchObject({
      step: 'stealing',
      passed: ['p3'],
      stealWindow: { endsAt: NOW + 2_000 + STEAL_MS },
    });
  });

  it('is undone by "Cofnij ruch"', () => {
    const open = window(1);
    const back = undoLast(pass(open, 'p3'), NOW + 2_000);

    expect(turnOf(back)).toMatchObject({ step: 'stealing', passed: [] });
  });
});
