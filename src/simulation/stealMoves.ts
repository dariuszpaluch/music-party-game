// The moves of the steal window: a challenger presses "Kradnę!", picks a gap and confirms; the window ends; the
// thief-pick clock runs out. The rules of a steal are checked in each move's `changes`, the one-thief rule in an
// invariant. Every move reads the stored game and decides what the app must answer.
import fc from 'fast-check';

import type { GameState, Turn } from '../server/game/state';
import { STEAL_COST } from '../shared/game';
import { toGuessing } from './endMoves';
import { move, type Invariant, type Sent, type SimCommand } from './harness';
import { fits, noOneLeftAfterThief, revealGivesCardOnce } from './reveals';
import { tokensOf } from './tokenRules';
import { activeTimeline, actorsOf, gapChange, mayChooseGap, sendAs, sendGap } from './turnMoves';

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
 * The game as `revealGivesCardOnce` needs it for a reveal that the pick itself causes: the window with the pick in it.
 * @param state - The game before the pick.
 * @param playerId - Who picks.
 * @param gap - The picked gap.
 */
const withPick = (state: GameState, playerId: string, gap: number): GameState =>
  state.table
    ? { ...state, table: { ...state.table, turn: { ...state.table.turn, steals: [{ playerId, gap }] } } }
    : state;

/** At most one thief per window: a pick belongs to the thief, and the thief is not the active player. */
export const oneThiefPerWindow: Invariant = ({ table }) => {
  const turn = table?.turn;
  if (!turn) return;
  if (turn.steals.length > 1) throw new Error(`${turn.steals.length} steals in one window`);
  if (turn.steals.some(({ playerId }) => playerId !== turn.thief?.playerId))
    throw new Error(`a steal of ${turn.steals[0].playerId}, but the thief is ${turn.thief?.playerId}`);
  if (turn.thief?.playerId === turn.playerId) throw new Error('the active player is the thief');
};

/**
 * After the lock-in (a lock-in or the end of the title step) the steal window opens only in a game that has one, and only
 * when another player has a token to steal with; else the card is revealed at once.
 */
export const stealWindowOpens: Invariant = ({ table }, sim, before) => {
  const [was, turn] = [before?.phase === 'playing' ? before.table?.turn : undefined, table?.turn];
  const locked = !!before && !!was && !!turn && was.card.trackId === turn.card.trackId && was.step === 'guessing';
  // A removal ends the turn too (nobody left), a timeout of the gap pick drops the card: neither is a lock-in
  if (!locked || sim.lastMove === 'undo' || sim.lastMove === 'remove' || turn.step === 'guessing') return;
  if (turn.outcome === 'timeout') return;
  const challenger = before.players.some(({ id, tokens }) => id !== was.playerId && tokens >= STEAL_COST);
  const opens = sim.stealWindow && challenger;
  if ((turn.step === 'stealing') !== opens)
    throw new Error(
      `after the lock-in the turn is ${turn.step}, but with ${sim.stealWindow ? 'a' : 'no'} steal window and ${challenger ? 'a' : 'no'} challenger with a token it must ${opens ? 'open a window' : 'reveal at once'}`,
    );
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
export const claim = (seat: number, able: boolean): SimCommand =>
  move(`claim(seat=${seat}${able ? ', able' : ''})`, async (sim, state) => {
    const open = windowOf(state);
    const mayClaim = ({ playerId }: { playerId: string }): boolean =>
      !!open &&
      playerId !== open.playerId &&
      !open.thief &&
      !open.passed.includes(playerId) &&
      tokensOf(state, playerId) >= STEAL_COST;
    const actors = actorsOf(sim, state);
    const ableSeats = actors.filter(mayClaim);
    // An `able` press waits for a window with a challenger: nothing is sent before
    if (able && !ableSeats.length) return null;
    const who = able ? ableSeats[seat % ableSeats.length] : actors[seat % actors.length];
    const res = await sendAs(sim, state, who.playerId, 'claim');
    return { res, expect: mayClaim(who) ? 'ok' : 'refused', changes: claimChange(who.playerId) } satisfies Sent;
  });
const claimMove = fc.record({ seat: fc.nat(), able: fc.boolean() }).map(({ seat, able }) => claim(seat, able));

/** How often a pass ended the window at once. The test reads it. */
export const passCounts = { early: 0, afterThief: 0 };

/**
 * "Nie kradnę" of a phone seat: accepted for a challenger with a token who did not pass and is not the thief; the active
 * player, a second pass, the thief, a player with no token and a removed phone are refused. The pass that leaves
 * nobody who can still steal (and no thief picking) reveals at once; a seat without a phone with a token keeps the window.
 * @param seat - Which phone seat presses.
 * @param able - The move looks for a seat who may pass, so most presses are accepted.
 */
export const pass = (seat: number, able: boolean): SimCommand =>
  move(`pass(seat=${seat}${able ? ', able' : ''})`, async (sim, state) => {
    const open = windowOf(state);
    const mayPass = (playerId: string): boolean =>
      !!open &&
      state.players.some(({ id }) => id === playerId) &&
      playerId !== open.playerId &&
      open.thief?.playerId !== playerId &&
      !open.passed.includes(playerId) &&
      tokensOf(state, playerId) >= STEAL_COST;
    const ableSeats = sim.seats.filter(({ playerId }) => mayPass(playerId));
    if (!sim.seats.length || (able && !ableSeats.length)) return null;
    const who = (able ? ableSeats : sim.seats)[seat % (able ? ableSeats : sim.seats).length];
    const accepted = mayPass(who.playerId);
    // Everybody but the active player has a phone and has passed, is the thief or has no token; nobody is picking
    const ends =
      accepted &&
      !open?.thief?.picking &&
      state.players.every(
        ({ id, phone }) =>
          id === open?.playerId ||
          (phone &&
            (id === who.playerId ||
              open?.passed.includes(id) ||
              open?.thief?.playerId === id ||
              tokensOf(state, id) < STEAL_COST)),
      );
    const res = await sendAs(sim, state, who.playerId, 'pass');
    return {
      res,
      expect: accepted ? 'ok' : 'refused',
      changes: (before, after) => {
        const now = after.table?.turn;
        if (ends) {
          passCounts.early += 1;
          if (now?.step !== 'revealed') throw new Error(`everybody passed, but the turn is ${now?.step}`);
          revealGivesCardOnce(before, after);
          return;
        }
        if (now?.step !== 'stealing' || !now.passed.includes(who.playerId))
          throw new Error(`the pass of ${who.playerId} is not in the open window (${now?.step})`);
        if (before.players.some(({ id }) => tokensOf(before, id) !== tokensOf(after, id)))
          throw new Error('a pass changed tokens');
      },
    } satisfies Sent;
  });
const passMove = fc.record({ seat: fc.nat(), able: fc.boolean() }).map(({ seat, able }) => pass(seat, able));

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
        // A thief the host removed is no player any more: its pick must be refused, and a `valid` one is not sent
        const thiefId = state.players.find(({ id }) => id === turn?.thief?.playerId)?.id;
        // A `valid` pick of the thief waits for a thief who picks: nothing is sent before
        if (valid && !(turn?.thief?.picking && thiefId)) return null;
        const actors = actorsOf(sim, state);
        const who = seat === undefined ? (thiefId ?? actors[0].playerId) : actors[seat % actors.length].playerId;
        const year = state.table?.turn.card.year ?? 0;
        const rightGap = timeline.filter((card) => card.year <= year).length;
        let gap = choice === 'right' ? rightGap : choice % (timeline.length + 2);
        // The gap of the lock-in is taken: a valid pick goes to the next one (a timeline has 2 gaps at least)
        if (valid && gap > timeline.length) gap = 0;
        if (valid && gap === turn?.gap) gap = (gap + 1) % (timeline.length + 1);
        const may =
          !!turn &&
          turn.thief?.playerId === who &&
          state.players.some(({ id }) => id === who) &&
          turn.thief.picking &&
          gap <= timeline.length &&
          gap !== turn.gap;
        const ends = may && noOneLeftAfterThief(state, turn);
        const res = await sendAs(sim, state, who, 'steal', { gap });
        return {
          res,
          expect: may ? 'ok' : 'refused',
          changes: (before, after) => {
            const now = after.table?.turn;
            // Everybody else passed during the pick: nobody can act any more, so the card is revealed at once
            if (ends) {
              passCounts.afterThief += 1;
              if (now?.step !== 'revealed') throw new Error(`the last thief picked, but the turn is ${now?.step}`);
              revealGivesCardOnce(withPick(before, who, gap), after);
              return;
            }
            if (now?.steals.length !== 1 || now.steals[0].gap !== gap || now.steals[0].playerId !== who)
              throw new Error(`the steals are ${JSON.stringify(now?.steals)}, not ${who} on ${gap}`);
            if (now.thief?.picking !== false || now.stealEndsAt === null || now.step !== 'stealing')
              throw new Error('the window did not run on after the pick');
            // The token was paid at "Kradnę!": the pick costs nothing more
            if (tokensOf(after, who) !== tokensOf(before, who)) throw new Error('the pick changed tokens');
          },
        } satisfies Sent;
      },
    ),
  );

/** The steal window ends (no thief is picking): the clock moves to its deadline and the card is revealed. */
export const windowEnds = move('stealWindowEnds', async (sim, state) => {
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

/**
 * The active player locks in a wrong gap, when the game runs and the timeline has `min` wrong gaps (2: a thief could
 * pick another wrong one).
 * @param min - How many wrong gaps the timeline needs.
 */
export const wrongLock = (min: number) =>
  move('wrongLock', async (sim, state) => {
    const wrong = wrongGaps(state);
    if (!mayChooseGap(state, wrong[0] ?? Infinity) || wrong.length < min) return null;
    const res = await sendGap(sim, state, 'lock-in', { gap: wrong[0] });
    return { res, expect: 'ok', changes: gapChange('lock-in', wrong[0]) } satisfies Sent;
  });

/**
 * The thief who picks confirms a wrong gap, or a right one, that is not the gap of the lock-in.
 * @param right - Whether the thief picks a gap where the card fits.
 */
export const thiefPicks = (right: boolean) =>
  move(right ? 'rightSteal' : 'wrongSteal', async (sim, state) => {
    const turn = windowOf(state);
    const thief = state.players.find(({ id }) => id === turn?.thief?.playerId);
    const timeline = activeTimeline(state);
    const gaps = right
      ? Array.from({ length: timeline.length + 1 }, (_, gap) => gap).filter((gap) =>
          fits(timeline, gap, turn?.card.year ?? 0),
        )
      : wrongGaps(state);
    const gap = gaps.find((other) => other !== turn?.gap);
    if (!turn?.thief?.picking || !thief || gap === undefined) return null;
    const res = await sendAs(sim, state, thief.id, 'steal', { gap });
    return {
      res,
      expect: 'ok',
      changes: (_before, after) => {
        if (after.table?.turn.steals[0]?.gap !== gap) throw new Error(`the steal is not on the gap ${gap}`);
      },
    } satisfies Sent;
  });

/**
 * A whole window in which a challenger steals, so the card goes to the thief (a right gap) or to nobody (a wrong one).
 * Random moves seldom make a wrong lock-in and a steal in the same window. Each part is nothing when its turn is not there.
 * @param right - Whether the thief picks a right gap.
 */
const thiefRun = (right: boolean): fc.Arbitrary<SimCommand> =>
  fc.constant({
    check: () => true,
    run: async (model, sim) => {
      for (const part of [toGuessing, wrongLock(right ? 1 : 2), claim(0, true), thiefPicks(right), windowEnds])
        await part.run(model, sim);
    },
    toString: () => (right ? 'rightThiefRun' : 'wrongThiefRun'),
  });

/** A whole window in which every phone passes one after the other: the last pass reveals at once. */
const passRun = fc.constant({
  check: () => true,
  run: async (model, sim) => {
    for (const part of [toGuessing, wrongLock(1), ...sim.seats.map(() => pass(0, true))]) await part.run(model, sim);
  },
  toString: () => 'passRun',
} satisfies SimCommand);

/** A window in which a challenger steals and another passes during the pick: the pick reveals at once. */
const passDuringPickRun = fc.constant({
  check: () => true,
  run: async (model, sim) => {
    for (const part of [toGuessing, wrongLock(2), claim(0, true), pass(0, true), thiefPicks(false)])
      await part.run(model, sim);
  },
  toString: () => 'passDuringPickRun',
} satisfies SimCommand);

/** The thief-pick clock runs out: the thief keeps the loss of the token and the window runs on. */
const thiefClockMove = fc.constant(
  move('thiefClockRunsOut', async (sim, state) => {
    const turn = windowOf(state);
    if (!turn?.thief?.picking || !(await sim.clockRunsOut())) return null;
    const ends = noOneLeftAfterThief(state, turn);
    return {
      expect: 'ok',
      changes: (before, after) => {
        const now = after.table?.turn;
        if (ends) {
          passCounts.afterThief += 1;
          if (now?.step !== 'revealed') throw new Error(`the last thief timed out, but the turn is ${now?.step}`);
          revealGivesCardOnce(before, after);
          return;
        }
        if (now?.step !== 'stealing' || now.thief?.picking !== false || now.stealEndsAt === null)
          throw new Error(`the window did not run on: step ${now?.step}, picking ${now?.thief?.picking}`);
        if (now.steals.length) throw new Error('a thief who ran out of time got a pick');
        // No refund for the thief who did not pick in time (a thief the host removed has no tokens to look at)
        const thiefId = turn.thief?.playerId ?? '';
        if (before.players.some(({ id }) => id === thiefId) && tokensOf(after, thiefId) !== tokensOf(before, thiefId))
          throw new Error('the token of the thief changed with the clock');
      },
    } satisfies Sent;
  }),
);

// The window is open only a short while: press and pick twice, so a steal happens often
export const stealMoves: fc.Arbitrary<SimCommand>[] = [
  claimMove,
  claimMove,
  passMove,
  stealPickMove,
  stealPickMove,
  fc.oneof(
    { arbitrary: windowEndsMove, weight: 3 },
    { arbitrary: thiefRun(false), weight: 1 },
    { arbitrary: thiefRun(true), weight: 1 },
    { arbitrary: passRun, weight: 1 },
    { arbitrary: passDuringPickRun, weight: 1 },
  ),
  thiefClockMove,
];
