// The moves of the basic turn: the active player selects, confirms and locks in a gap, the host presses "Następny",
// the clock runs out, and a player tries to act out of turn (the game must refuse it).
import fc from 'fast-check';

import type { GameState } from '../server/game/state';
import type { Seat } from '../shared/game';
import { move, type Sent, type Sim, type SimCommand } from './harness';

/** `right`: a gap where the card fits. A number: any gap, also one past the end of the timeline (refused). */
type GapChoice = 'right' | number;
type AnswerChoice = 'right' | 'wrong' | 'empty';
type GapAction = 'select' | 'pick' | 'lock-in';

// A wrong gap more often than a right one: a wrong gap is what gives a thief a chance
const gapArb: fc.Arbitrary<GapChoice> = fc.oneof(
  { arbitrary: fc.constant('right' as const), weight: 1 },
  { arbitrary: fc.nat({ max: 20 }), weight: 2 },
);
const answerArb = fc.constantFrom<AnswerChoice>('right', 'wrong', 'empty');
// The lock-in twice: it opens the steal window, and the steal moves need that
const actionArb = fc.constantFrom<GapAction>('select', 'pick', 'lock-in', 'lock-in');
const WRONG_ANSWER = { title: 'Zła piosenka', artist: 'Nikt' };

/**
 * The seat of the active player.
 * @param sim - The game.
 * @param state - The stored game (it has a table: the game has started).
 */
export const activeSeat = (sim: Sim, state: GameState): Seat => {
  const seat = sim.seats.find(({ playerId }) => playerId === state.table?.turn.playerId);
  if (!seat) throw new Error('simulator: no active seat');
  return seat;
};

/**
 * The timeline of the active player.
 * @param state - The stored game.
 */
export const activeTimeline = (state: GameState) =>
  state.players.find(({ id }) => id === state.table?.turn.playerId)?.timeline ?? [];

/**
 * The gap a choice means now.
 * @param state - The stored game.
 * @param choice - The generated choice.
 * @returns a gap of the active player's timeline, or one past its end.
 */
export const gapOf = (state: GameState, choice: GapChoice): number => {
  const timeline = activeTimeline(state);
  if (choice !== 'right') return choice % (timeline.length + 2);
  const year = state.table?.turn.card.year ?? 0;
  return timeline.filter((card) => card.year <= year).length;
};

/**
 * Whether the active player may choose this gap now: the game runs, is not paused, the turn guesses, the gap is on the timeline.
 * @param state - The stored game.
 * @param gap - The gap.
 */
export const mayChooseGap = (state: GameState, gap: number): boolean => {
  const table = state.phase === 'playing' ? state.table : null;
  return !!table && !table.paused && table.turn.step === 'guessing' && gap <= activeTimeline(state).length;
};

/**
 * What the player types with the lock-in.
 * @param state - The stored game.
 * @param choice - The generated choice.
 */
export const answerOf = (state: GameState, choice: AnswerChoice): { title?: string; artist?: string } => {
  const card = state.table?.turn.card;
  if (choice === 'right' && card) return { title: card.title, artist: card.artist };
  return choice === 'wrong' ? WRONG_ANSWER : {};
};

/**
 * A gap move of a player.
 * @param sim - The game.
 * @param action - Which route.
 * @param seat - Who sends it.
 * @param body - The gap and, for the lock-in, the answer.
 */
export const sendGap = (sim: Sim, action: GapAction, seat: Seat, body: object): Promise<Response> =>
  sim.send(`/player/${action}`, body, seat.token);

/**
 * What an accepted gap move must change: select stores the selected gap, pick the gap, lock-in locks the gap in: the
 * turn is revealed at once in a game with no steal window or when nobody can steal, else the steal window is open.
 * @param action - Which route.
 * @param gap - The gap that was sent.
 */
export const gapChange =
  (action: GapAction, gap: number): NonNullable<Sent['changes']> =>
  (_before, { table }) => {
    const turn = table?.turn;
    if (action === 'select' && turn?.selected !== gap) throw new Error(`selected is ${turn?.selected}, not ${gap}`);
    if (action === 'pick' && (turn?.gap !== gap || turn.step !== 'guessing'))
      throw new Error(`gap is ${turn?.gap} in step ${turn?.step}, not ${gap} in guessing`);
    const opened = turn?.step === 'stealing' || (turn?.step === 'revealed' && !!turn.outcome);
    if (action === 'lock-in' && (!opened || turn?.gap !== gap))
      throw new Error(`step is ${turn?.step} with gap ${turn?.gap} and outcome ${turn?.outcome}, not locked on ${gap}`);
  };

/** The active player selects, confirms or locks in a gap. */
const gapMove = fc
  .record({ action: actionArb, gap: gapArb, answer: answerArb })
  .map(({ action, gap: choice, answer }) =>
    move(`${action}(gap=${choice}${action === 'lock-in' ? `, answer=${answer}` : ''})`, async (sim, state) => {
      const gap = gapOf(state, choice);
      const body = action === 'lock-in' ? { gap, ...answerOf(state, answer) } : { gap };
      const res = await sendGap(sim, action, activeSeat(sim, state), body);
      return {
        res,
        expect: mayChooseGap(state, gap) ? 'ok' : 'refused',
        changes: gapChange(action, gap),
      } satisfies Sent;
    }),
  );

/** Another player sends a gap move: never their turn. */
const outOfTurnMove = fc
  .record({ seat: fc.nat(), action: actionArb, gap: fc.nat({ max: 5 }) })
  .map(({ seat, action, gap }) =>
    move(`outOfTurn(seat=${seat}, ${action}, gap=${gap})`, async (sim, state) => {
      const others = sim.seats.filter(({ playerId }) => playerId !== state.table?.turn.playerId);
      const res = await sendGap(sim, action, others[seat % others.length], { gap });
      return { res, expect: 'refused' } satisfies Sent;
    }),
  );

/**
 * "Następny" ends the game, or deals a new card (the next player, or the same one in a tie-break) to guess.
 * @param before - The game before.
 * @param after - The game after.
 */
export const nextChange = (before: GameState, after: GameState): void => {
  if (after.phase === 'ended') return;
  const { turn } = after.table ?? {};
  if (turn?.card.trackId === before.table?.turn.card.trackId || turn?.step !== 'guessing')
    throw new Error(`the turn is still ${turn?.card.trackId} in step ${turn?.step}, not a new card to guess`);
};

/** The host presses "Następny": only after the reveal. */
const nextMove = fc.constant(
  move('next', async (sim, state) => {
    const revealed = state.phase === 'playing' && !state.table?.paused && state.table?.turn.step === 'revealed';
    return { res: await sim.send('/host/game/next'), expect: revealed ? 'ok' : 'refused', changes: nextChange };
  }),
);

/**
 * Where the game is: phase, turn card, step and the clock that runs. Each clock that runs out changes one of them.
 * @param state - The stored game.
 */
const stepOf = ({ phase, table }: GameState): string =>
  `${phase}/${table?.turn.card.trackId}/${table?.turn.step}/${table?.turn.clock?.name}`;

/** The running clock runs out: the gap pick, the title step or the auto-advance after the reveal (not the steal window). */
const clockMove = fc.constant(
  move('clockRunsOut', async (sim, state) => {
    // The clocks of the steal window have their own moves (`stealMoves.ts`)
    if (state.table?.turn.step === 'stealing') return null;
    if (!(await sim.clockRunsOut())) return null;
    return {
      expect: 'ok',
      changes: (_before, after) => {
        if (stepOf(after) === stepOf(state)) throw new Error(`the clock ran out and nothing changed: ${stepOf(after)}`);
      },
    } satisfies Sent;
  }),
);

// The gap move 3 times: a turn needs a lock-in, so games move on; out of turn is a small share
export const turnMoves: fc.Arbitrary<SimCommand>[] = [gapMove, gapMove, gapMove, outOfTurnMove, nextMove, clockMove];
