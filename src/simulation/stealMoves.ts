// The moves of the steal window: a challenger presses "Kradnę!", picks a gap and confirms; the window ends; the
// thief-pick clock runs out. The rules of a steal are checked in each move's `changes`, the one-thief rule in an
// invariant. Every move reads the stored game and decides what the app must answer.
import fc from 'fast-check';

import type { GameState, Turn } from '../server/game/state';
import { STEAL_COST, type Seat } from '../shared/game';
import { move, type Invariant, type Sent, type SimCommand } from './harness';
import { activeSeat, gapChange, mayChooseGap, sendGap } from './turnMoves';

/**
 * The turn of an open steal window (the game runs, is not paused).
 * @param state - The stored game.
 * @returns the turn, or undefined when no window is open.
 */
const windowOf = (state: GameState): Turn | undefined => {
  const table = state.phase === 'playing' ? state.table : null;
  return table && !table.paused && table.turn.step === 'stealing' ? table.turn : undefined;
};

/**
 * The timeline of the active player.
 * @param state - The stored game.
 */
const activeTimeline = (state: GameState) =>
  state.players.find(({ id }) => id === state.table?.turn.playerId)?.timeline ?? [];

/**
 * Whether a card of this year fits a gap of a timeline: no card before the gap is younger, none after it is older.
 * Written again here, not taken from the game: the rule must not be checked with itself.
 * @param timeline - The cards.
 * @param gap - The gap.
 * @param year - The year of the card.
 */
const fits = (timeline: readonly { year: number }[], gap: number, year: number): boolean =>
  timeline.slice(0, gap).every((card) => card.year <= year) && timeline.slice(gap).every((card) => card.year >= year);

/**
 * The tokens of a player.
 * @param state - The stored game.
 * @param playerId - Who.
 */
const tokensOf = (state: GameState, playerId: string): number =>
  state.players.find(({ id }) => id === playerId)?.tokens ?? NaN;

/** At most one thief per window: a pick belongs to the thief, and the thief is not the active player. */
export const oneThiefPerWindow: Invariant = ({ table }) => {
  const turn = table?.turn;
  if (!turn) return;
  if (turn.steals.length > 1) throw new Error(`${turn.steals.length} steals in one window`);
  if (turn.steals.some(({ playerId }) => playerId !== turn.thief?.playerId))
    throw new Error(`a steal of ${turn.steals[0].playerId}, but the thief is ${turn.thief?.playerId}`);
  if (turn.thief?.playerId === turn.playerId) throw new Error('the active player is the thief');
};

/** Who got the card at the reveals after a steal window (`wrongThief`: a thief picked a wrong gap and got nothing). The test reads it to check that every case ran. */
export const revealCounts = { active: 0, thief: 0, discard: 0, wrongThief: 0 };

/**
 * What the reveal after a steal window must do with the card, as the game rules say: the active player when their gap is
 * right, else the thief when their gap is right, else the discard pile; never two of them.
 * @param before - The game in the steal window.
 * @param after - The game after the reveal.
 */
export const revealGivesCardOnce = (before: GameState, after: GameState): void => {
  const turn = before.table?.turn;
  const next = after.table;
  if (!turn || !next || turn.gap === null) throw new Error('the window had no locked gap');
  const timeline = activeTimeline(before);
  const pick = turn.steals[0];
  const activeRight = fits(timeline, turn.gap, turn.card.year);
  const thiefRight = !activeRight && !!pick && fits(timeline, pick.gap, turn.card.year);
  const receiver = activeRight ? turn.playerId : thiefRight ? pick.playerId : null;
  const lengthOf = (state: GameState, id: string) => state.players.find((player) => player.id === id)?.timeline.length;
  for (const { id, timeline: cards } of before.players) {
    const gained = (lengthOf(after, id) ?? NaN) - cards.length;
    if (gained !== (id === receiver ? 1 : 0)) throw new Error(`${id} gained ${gained} cards, receiver is ${receiver}`);
    // A token is only paid at "Kradnę!": the reveal never takes one
    if (tokensOf(after, id) < tokensOf(before, id)) throw new Error(`${id} lost a token at the reveal`);
  }
  const discarded = next.discard.length - (before.table?.discard.length ?? 0);
  if (discarded !== (receiver ? 0 : 1)) throw new Error(`${discarded} cards discarded, receiver is ${receiver}`);
  const placed = after.players
    .find(({ id }) => id === receiver)
    ?.timeline.some((card) => card.trackId === turn.card.trackId);
  if (receiver && !placed) throw new Error(`the card is not on the timeline of ${receiver}`);
  if (!activeRight && pick && !thiefRight) revealCounts.wrongThief += 1;
  revealCounts[activeRight ? 'active' : thiefRight ? 'thief' : 'discard'] += 1;
  const stolenBy = thiefRight ? pick.playerId : null;
  if (next.turn.stolenBy !== stolenBy) throw new Error(`stolenBy is ${next.turn.stolenBy}, not ${stolenBy}`);
  if (next.turn.outcome !== (activeRight ? 'right' : 'wrong')) throw new Error(`outcome is ${next.turn.outcome}`);
};

/**
 * "Kradnę!" froze the window for the thief, who paid 1 token; nobody else paid.
 * @param thiefId - Who pressed.
 */
const claimChange =
  (thiefId: string): NonNullable<Sent['changes']> =>
  (before, after) => {
    const { thief, stealEndsAt, clock } = after.table?.turn ?? {};
    if (thief?.playerId !== thiefId || !thief.picking) throw new Error(`the thief is ${thief?.playerId}`);
    if (stealEndsAt !== null || clock?.name !== 'thiefPick')
      throw new Error(`the window is not frozen: ${stealEndsAt}, clock ${clock?.name}`);
    for (const { id } of before.players) {
      const paid = tokensOf(before, id) - tokensOf(after, id);
      if (paid !== (id === thiefId ? STEAL_COST : 0)) throw new Error(`${id} paid ${paid} tokens`);
    }
  };

/**
 * A player presses "Kradnę!": a challenger with a token may; the active player, a second thief or a player with no
 * token may not. `able`: the move looks for a challenger who may, so most presses are accepted; the others are raw.
 */
const claim = (seat: number, able: boolean): SimCommand =>
  move(`claim(seat=${seat}${able ? ', able' : ''})`, async (sim, state) => {
    const open = windowOf(state);
    const mayClaim = ({ playerId }: Seat): boolean =>
      !!open && playerId !== open.playerId && !open.thief && tokensOf(state, playerId) >= STEAL_COST;
    const ableSeats = sim.seats.filter(mayClaim);
    // An `able` press waits for a window with a challenger: nothing is sent before
    if (able && !ableSeats.length) return null;
    const who = able ? ableSeats[seat % ableSeats.length] : sim.seats[seat % sim.seats.length];
    const res = await sim.send('/player/steal/claim', {}, who.token);
    return { res, expect: mayClaim(who) ? 'ok' : 'refused', changes: claimChange(who.playerId) } satisfies Sent;
  });
const claimMove = fc.record({ seat: fc.nat(), able: fc.boolean() }).map(({ seat, able }) => claim(seat, able));

/**
 * The thief (or someone else) confirms a gap of the active player's timeline. `right`: a gap the card fits. `valid`:
 * the thief sends a free gap of the timeline, so most picks are accepted; the others are raw numbers (also too big ones).
 */
const stealPickMove = fc
  .record({
    seat: fc.oneof({ arbitrary: fc.constant(undefined), weight: 3 }, { arbitrary: fc.nat(), weight: 1 }),
    gap: fc.oneof(
      { arbitrary: fc.constant('right' as const), weight: 1 },
      { arbitrary: fc.nat({ max: 20 }), weight: 2 },
    ),
    valid: fc.boolean(),
  })
  .map(({ seat, gap: choice, valid }) =>
    move(
      `stealPick(${seat === undefined ? 'thief' : `seat=${seat}`}, gap=${choice}${valid ? ', valid' : ''})`,
      async (sim, state) => {
        const turn = windowOf(state);
        const timeline = activeTimeline(state);
        const thiefSeat = sim.seats.find(({ playerId }) => playerId === turn?.thief?.playerId);
        // A `valid` pick of the thief waits for a thief who picks: nothing is sent before
        if (valid && !(turn?.thief?.picking && thiefSeat)) return null;
        const who = seat === undefined ? (thiefSeat ?? sim.seats[0]) : sim.seats[seat % sim.seats.length];
        const year = state.table?.turn.card.year ?? 0;
        const rightGap = timeline.filter((card) => card.year <= year).length;
        let gap = choice === 'right' ? rightGap : choice % (timeline.length + 2);
        // The gap of the lock-in is taken: a valid pick goes to the next one (a timeline has 2 gaps at least)
        if (valid && gap > timeline.length) gap = 0;
        if (valid && gap === turn?.gap) gap = (gap + 1) % (timeline.length + 1);
        const may =
          !!turn &&
          turn.thief?.playerId === who.playerId &&
          turn.thief.picking &&
          gap <= timeline.length &&
          gap !== turn.gap;
        const res = await sim.send('/player/steal', { gap }, who.token);
        return {
          res,
          expect: may ? 'ok' : 'refused',
          changes: (before, after) => {
            const now = after.table?.turn;
            if (now?.steals.length !== 1 || now.steals[0].gap !== gap || now.steals[0].playerId !== who.playerId)
              throw new Error(`the steals are ${JSON.stringify(now?.steals)}, not ${who.playerId} on ${gap}`);
            if (now.thief?.picking !== false || now.stealEndsAt === null || now.step !== 'stealing')
              throw new Error('the window did not run on after the pick');
            // The token was paid at "Kradnę!": the pick costs nothing more
            if (tokensOf(after, who.playerId) !== tokensOf(before, who.playerId))
              throw new Error('the pick changed tokens');
          },
        } satisfies Sent;
      },
    ),
  );

/** The steal window ends (no thief is picking): the clock moves to its deadline and the card is revealed. */
const windowEnds = move('stealWindowEnds', async (sim, state) => {
  const turn = windowOf(state);
  if (!turn || turn.thief?.picking || !(await sim.clockRunsOut())) return null;
  return { expect: 'ok', changes: revealGivesCardOnce } satisfies Sent;
});
const windowEndsMove = fc.constant(windowEnds);

/**
 * The gaps of the active player's timeline where the card does not fit.
 * @param state - The stored game.
 */
const wrongGaps = (state: GameState): number[] => {
  const timeline = activeTimeline(state);
  const year = state.table?.turn.card.year ?? 0;
  return Array.from({ length: timeline.length + 1 }, (_, gap) => gap).filter((gap) => !fits(timeline, gap, year));
};

/** The active player locks in a wrong gap, when the game runs and a thief could pick another wrong one. */
const wrongLock = move('wrongLock', async (sim, state) => {
  const wrong = wrongGaps(state);
  if (!mayChooseGap(state, wrong[0] ?? Infinity) || wrong.length < 2) return null;
  const res = await sendGap(sim, 'lock-in', activeSeat(sim, state), { gap: wrong[0] });
  return { res, expect: 'ok', changes: gapChange('lock-in', wrong[0]) } satisfies Sent;
});

/** The thief who picks confirms a wrong gap that is not the gap of the lock-in. */
const wrongSteal = move('wrongSteal', async (sim, state) => {
  const turn = windowOf(state);
  const thief = sim.seats.find(({ playerId }) => playerId === turn?.thief?.playerId);
  const gap = wrongGaps(state).find((wrong) => wrong !== turn?.gap);
  if (!turn?.thief?.picking || !thief || gap === undefined) return null;
  const res = await sim.send('/player/steal', { gap }, thief.token);
  return {
    res,
    expect: 'ok',
    changes: (_before, after) => {
      if (after.table?.turn.steals[0]?.gap !== gap) throw new Error(`the steal is not on the wrong gap ${gap}`);
    },
  } satisfies Sent;
});

/**
 * A whole window in which a challenger steals on a wrong gap, so the card goes to nobody. Random moves seldom make a
 * wrong lock-in and a wrong steal in the same window. Each part is nothing when its turn is not there.
 */
const wrongThiefRun: fc.Arbitrary<SimCommand> = fc.constant({
  check: () => true,
  run: async (model, sim) => {
    for (const part of [wrongLock, claim(0, true), wrongSteal, windowEnds]) await part.run(model, sim);
  },
  toString: () => 'wrongThiefRun',
});

/** The thief-pick clock runs out: the thief keeps the loss of the token and the window runs on. */
const thiefClockMove = fc.constant(
  move('thiefClockRunsOut', async (sim, state) => {
    const turn = windowOf(state);
    if (!turn?.thief?.picking || !(await sim.clockRunsOut())) return null;
    return {
      expect: 'ok',
      changes: (before, after) => {
        const now = after.table?.turn;
        if (now?.step !== 'stealing' || now.thief?.picking !== false || now.stealEndsAt === null)
          throw new Error(`the window did not run on: step ${now?.step}, picking ${now?.thief?.picking}`);
        if (now.steals.length) throw new Error('a thief who ran out of time got a pick');
        // No refund for the thief who did not pick in time
        if (tokensOf(after, turn.thief?.playerId ?? '') !== tokensOf(before, turn.thief?.playerId ?? ''))
          throw new Error('the token of the thief changed with the clock');
      },
    } satisfies Sent;
  }),
);

// The window is open only a short while: press and pick twice, so a steal happens often
export const stealMoves: fc.Arbitrary<SimCommand>[] = [
  claimMove,
  claimMove,
  stealPickMove,
  stealPickMove,
  fc.oneof({ arbitrary: windowEndsMove, weight: 3 }, { arbitrary: wrongThiefRun, weight: 1 }),
  thiefClockMove,
];
