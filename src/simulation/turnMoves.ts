// The moves of the basic turn: the active player selects, confirms and locks in a gap, answers "Znasz tytuł i
// wykonawcę?" (TAK / NIE), the host presses "Następny", the clock runs out, and a player tries to act out of turn (the
// game must refuse it).
import fc from 'fast-check';

import type { GameState } from '../server/game/state';
import { turnIdOf } from '../server/game/views';
import { move, type Sent, type Sim, type SimCommand } from './harness';

/** `right`: a gap where the card fits. A number: any gap, also one past the end of the timeline (refused). */
type GapChoice = 'right' | number;
type AnswerChoice = 'right' | 'wrong' | 'empty';
export type GapAction = 'select' | 'pick' | 'lock-in';

// A wrong gap more often than a right one: a wrong gap is what gives a thief a chance
const gapArb: fc.Arbitrary<GapChoice> = fc.oneof(
  { arbitrary: fc.constant('right' as const), weight: 1 },
  { arbitrary: fc.nat({ max: 20 }), weight: 2 },
);
const answerArb = fc.constantFrom<AnswerChoice>('right', 'wrong', 'empty');
// The lock-in twice: it opens the steal window, and the steal moves need that
const actionArb = fc.constantFrom<GapAction>('select', 'pick', 'lock-in', 'lock-in');
const WRONG_ANSWER = { title: 'Zła piosenka', artist: 'Nikt' };

/** The moves a player sends from a phone, and that the host sends for a player without one. */
export type PlayerRoute = 'select' | 'pick' | 'lock-in' | 'ask' | 'claim' | 'pass' | 'steal' | 'skip' | 'trade';

const PHONE_ROUTES: Record<PlayerRoute, string> = {
  select: '/player/select',
  pick: '/player/pick',
  'lock-in': '/player/lock-in',
  ask: '/player/ask',
  claim: '/player/steal/claim',
  pass: '/player/steal/pass',
  steal: '/player/steal',
  skip: '/player/skip',
  trade: '/player/trade',
};
/**
 * The host's route for each move of a seat without a phone. The host has none for a selection (a tap), a skip, a pass
 * and the ask step (a seat without a phone has none).
 */
const HOST_ROUTES: Partial<Record<PlayerRoute, string>> = {
  pick: '/host/game/host-play/pick',
  'lock-in': '/host/game/host-play/lock-in',
  claim: '/host/game/host-play/steal/claim',
  steal: '/host/game/host-play/steal',
  trade: '/host/game/host-play/trade',
};

/** How often the host's moves for a player without a phone were accepted, per route. The test reads it. */
export const hostPlayCounts: Record<string, number> = {};

/** Sets the counts of the host's moves back to zero. */
export const resetHostPlayCounts = (): void => {
  for (const route of Object.keys(HOST_ROUTES)) hostPlayCounts[route] = 0;
};
resetHostPlayCounts();

/**
 * Whether a move of a player can be sent: a seat with a phone sends all of them, the host has no route for a selection
 * and a skip.
 * @param sim - The game.
 * @param playerId - Who moves.
 * @param route - Which move.
 */
export const canSendAs = (sim: Sim, playerId: string, route: PlayerRoute): boolean =>
  sim.seats.some((seat) => seat.playerId === playerId) || route in HOST_ROUTES;

/**
 * The host plays a move for a player: the route names the turn, and the player for a steal or a trade. Only a player
 * without a phone is accepted.
 * @param sim - The game.
 * @param state - The stored game.
 * @param playerId - Who the host plays for.
 * @param route - Which move.
 * @param body - What a phone would send.
 * @throws Error when the host has no route for this move.
 */
export const sendByHost = async (
  sim: Sim,
  state: GameState,
  playerId: string,
  route: PlayerRoute,
  body: object = {},
): Promise<Response> => {
  const hostRoute = HOST_ROUTES[route];
  if (!hostRoute) throw new Error(`simulator: the host has no ${route} for a player without a phone`);
  const turnId = turnIdOf(state.table?.turn.card.trackId ?? '');
  const res = await sim.send(hostRoute, { turnId, playerId, ...body });
  if (res.ok) hostPlayCounts[route] += 1;
  return res;
};

/**
 * Sends a move of a player: from the phone of a seat (with its token), or by the host for a player without a phone. The
 * phone of a removed player is still a seat, so its move goes out too (and must be refused).
 * @param sim - The game.
 * @param state - The stored game (the host's routes name the turn).
 * @param playerId - Who moves.
 * @param route - Which move.
 * @param body - What the phone sends (a gap, a lock-in).
 * @throws Error when the player has no phone and the host has no route for this move (see `canSendAs`).
 */
export const sendAs = async (
  sim: Sim,
  state: GameState,
  playerId: string,
  route: PlayerRoute,
  body: object = {},
): Promise<Response> => {
  const seat = sim.seats.find((other) => other.playerId === playerId);
  return seat ? sim.send(PHONE_ROUTES[route], body, seat.token) : sendByHost(sim, state, playerId, route, body);
};

/**
 * The players who can send a move: the players without a phone (the host plays for them), then the seats of the phones,
 * also those of removed players (their moves must be refused).
 * @param sim - The game.
 * @param state - The stored game.
 * @returns the player ids.
 */
export const actorsOf = (sim: Sim, state: GameState): { playerId: string }[] => [
  ...state.players.filter(({ phone }) => !phone).map(({ id }) => ({ playerId: id })),
  ...sim.seats,
];

/**
 * The id of the active player (the turn keeps the id when the host removed that player and nobody was left).
 * @param state - The stored game (it has a table: the game has started).
 */
export const activeId = (state: GameState): string => state.table?.turn.playerId ?? '';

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
 * A gap move of the active player: from the phone, or by the host for a player without a phone.
 * @param sim - The game.
 * @param state - The stored game.
 * @param action - Which route.
 * @param body - The gap and, for the lock-in, the answer.
 */
export const sendGap = (sim: Sim, state: GameState, action: GapAction, body: object): Promise<Response> =>
  sendAs(sim, state, activeId(state), action, body);

/**
 * What an accepted gap move must change: select stores the selected gap, pick the gap, lock-in locks the gap in and the
 * turn leaves the guessing (a steal window or a reveal; `stealWindowOpens` in `stealMoves.ts` checks which one).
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
      // The host has no selection for a player without a phone (it is only a tap)
      if (!canSendAs(sim, activeId(state), action)) return null;
      const res = await sendGap(sim, state, action, body);
      return {
        res,
        expect: mayChooseGap(state, gap) ? 'ok' : 'refused',
        changes: gapChange(action, gap),
      } satisfies Sent;
    }),
  );

/**
 * Whether the player may answer the ask step now: the game runs, is not paused, it is their turn and the step waits.
 * @param state - The stored game.
 * @param playerId - Who answers.
 */
export const mayAsk = (state: GameState, playerId: string): boolean => {
  const table = state.phase === 'playing' ? state.table : null;
  const turn = table?.turn;
  return !!turn && !table.paused && turn.playerId === playerId && turn.step === 'guessing' && turn.ask === 'open';
};

/**
 * What an accepted answer to the ask step must change: TAK starts the title step; NIE locks the gap in (the selected one
 * after "Wróć") with no answer and no token, and the turn leaves the guessing (`stealWindowOpens` judges the window).
 * The ask clock that runs out must do what NIE does.
 * @param knows - TAK (true) or NIE (false).
 */
export const askChange =
  (knows: boolean): NonNullable<Sent['changes']> =>
  (before, after) => {
    const [was, now] = [before.table?.turn, after.table?.turn];
    if (knows) {
      if (now?.ask !== 'yes' || now.step !== 'guessing' || now.clock?.name !== 'title')
        throw new Error(`TAK left the ask ${now?.ask} in step ${now?.step} with the clock ${now?.clock?.name}`);
      return;
    }
    const locked = was?.selected ?? was?.gap;
    const answer = now?.answer;
    if (now?.ask !== 'no' || now.step === 'guessing' || now.gap !== locked)
      throw new Error(
        `NIE left the ask ${now?.ask} in step ${now?.step} with gap ${now?.gap}, not locked on ${locked}`,
      );
    if (answer?.title !== '' || answer.artist !== '' || answer.verdict !== 'none' || answer.tokenGranted)
      throw new Error(`NIE left the answer ${JSON.stringify(answer)}, not an empty one with no token`);
  };

/** In the gap pick the active phone confirms the right gap first: random moves seldom stop in the ask step. */
const pickFirst = move(
  'pick',
  async (sim, state) => {
    const gap = gapOf(state, 'right');
    const seat = sim.seats.some(({ playerId }) => playerId === activeId(state));
    if (!seat || !mayChooseGap(state, gap) || state.table?.turn.gap !== null) return null;
    return { res: await sendGap(sim, state, 'pick', { gap }), expect: 'ok', changes: gapChange('pick', gap) };
  },
  true,
);

/**
 * The active player answers "Znasz tytuł i wykonawcę?" (now and then another phone does: refused), after a pick when
 * the turn is at the gap pick. Nothing is sent for a seat without a phone: the host has no ask step for it.
 */
const askMove = fc
  .record({ knows: fc.boolean(), other: fc.oneof({ arbitrary: fc.constant(false), weight: 4 }, fc.constant(true)) })
  .map(({ knows, other }): SimCommand => ({
    check: () => true,
    run: async (model, sim) => {
      for (const part of [pickFirst, answerAsk(knows, other)]) await part.run(model, sim);
    },
    toString: () => `ask(${knows ? 'yes' : 'no'}${other ? ', other' : ''})`,
  }));

/**
 * One answer to the ask step.
 * @param knows - TAK (true) or NIE (false).
 * @param other - Another phone answers (must be refused).
 * @param quick - Tells the invariants to skip their costly part (a step of a compound move).
 */
export const answerAsk = (knows: boolean, other = false, quick = false): SimCommand =>
  move(
    `${knows ? 'askYes' : 'askNo'}${other ? '(other)' : ''}`,
    async (sim, state) => {
      const active = activeId(state);
      const seat = other
        ? sim.seats.find(({ playerId }) => playerId !== active)
        : sim.seats.find(({ playerId }) => playerId === active);
      if (!seat) return null;
      const res = await sendAs(sim, state, seat.playerId, 'ask', { knows });
      return { res, expect: mayAsk(state, seat.playerId) ? 'ok' : 'refused', changes: askChange(knows) } satisfies Sent;
    },
    quick,
  );

/** Another player sends a gap move: never their turn. */
const outOfTurnMove = fc
  .record({ seat: fc.nat(), action: actionArb, gap: fc.nat({ max: 5 }) })
  .map(({ seat, action, gap }) =>
    move(`outOfTurn(seat=${seat}, ${action}, gap=${gap})`, async (sim, state) => {
      // Phones only: the host's moves belong to the turn, so they name no other player
      const others = sim.seats.filter(({ playerId }) => playerId !== state.table?.turn.playerId);
      if (!others.length) return null;
      const res = await sim.send(`/player/${action}`, { gap }, others[seat % others.length].token);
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
    // With nobody at the table "Następny" waits for the host to add a player, unless the deck is empty: that ends the game
    // at once. (With nobody and a tie-break round the game ends too: no rule says what is right, so nothing is sent.)
    const { table } = state;
    const nobody = !!table && !table.order.length && !table.pending.length;
    if (revealed && nobody && table.tieBreak) return null;
    const waits = nobody && table.deck.length > 0;
    return {
      res: await sim.send('/host/game/next'),
      expect: revealed && !waits ? 'ok' : 'refused',
      changes: nextChange,
    };
  }),
);

/**
 * Where the game is: phase, turn card, step and the clock that runs. Each clock that runs out changes one of them.
 * @param state - The stored game.
 */
const stepOf = ({ phase, table }: GameState): string =>
  `${phase}/${table?.turn.card.trackId}/${table?.turn.step}/${table?.turn.clock?.name}`;

/** Which cases of a clock that ran out were seen (`clockMoves.ts` drives them). The test reads it. */
export const clockCounts = { gapPickSelected: 0, gapPickEmpty: 0, askTimeout: 0, titleOtherGap: 0 };

/** Sets the counts of the clocks back to zero. */
export const resetClockCounts = (): void => {
  Object.assign(clockCounts, { gapPickSelected: 0, gapPickEmpty: 0, askTimeout: 0, titleOtherGap: 0 });
};

/**
 * What the game must do when the gap-pick clock, the ask clock or the title clock runs out, as the rules say (the other
 * clocks only must change the step):
 * - gap pick with a gap selected: that gap is confirmed (not gap 0) and the ask step starts with its clock (the title
 *   step for a seat without a phone);
 * - ask step: what NIE does (`askChange`);
 * - gap pick with nothing selected: the card drops, nobody gets it, and the turn is `revealed` with the outcome `timeout`;
 * - title step: the gap that is selected at that moment is locked in (after "Wróć" it may differ from the picked one),
 *   with no answer; `stealWindowOpens` in `stealMoves.ts` judges the window.
 * @param before - The game before the clock ran out.
 * @param after - The game after it.
 */
const clockRuleHolds = (before: GameState, after: GameState): void => {
  const [was, now] = [before.table?.turn, after.table?.turn];
  if (!was || !now) throw new Error('a clock ran out with no turn');
  if (was.clock?.name === 'gapPick' && was.selected !== null) {
    clockCounts.gapPickSelected += 1;
    const phone = before.players.find(({ id }) => id === was.playerId)?.phone;
    if (now.gap !== was.selected || now.step !== 'guessing' || now.clock?.name !== (phone ? 'ask' : 'title'))
      throw new Error(
        `the gap pick ran out with the gap ${was.selected} selected: gap ${now.gap}, step ${now.step}, clock ${now.clock?.name}`,
      );
  } else if (was.clock?.name === 'gapPick') {
    clockCounts.gapPickEmpty += 1;
    const dropped = after.table?.discard.length === (before.table?.discard.length ?? 0) + 1;
    if (now.step !== 'revealed' || now.outcome !== 'timeout' || now.gap !== null || !dropped)
      throw new Error(`the gap pick ran out with nothing selected: step ${now.step}, outcome ${now.outcome}`);
  } else if (was.clock?.name === 'ask') {
    clockCounts.askTimeout += 1;
    askChange(false)(before, after);
  } else if (was.clock?.name === 'title') {
    const locked = was.selected ?? was.gap;
    if (locked !== was.gap) clockCounts.titleOtherGap += 1;
    if (now.gap !== locked || now.answer?.title !== '' || now.answer.artist !== '')
      throw new Error(
        `the title step ran out with the gap ${locked}: locked ${now.gap}, answer ${JSON.stringify(now.answer)}`,
      );
  }
};

/** The running clock runs out: the gap pick, the ask step, the title step or the auto-advance after the reveal (not the steal window). */
export const clockRuns = move('clockRunsOut', async (sim, state) => {
  // The clocks of the steal window have their own moves (`stealMoves.ts`)
  if (state.table?.turn.step === 'stealing') return null;
  if (!(await sim.clockRunsOut())) return null;
  return {
    expect: 'ok',
    changes: (_before, after) => {
      if (stepOf(after) === stepOf(state)) throw new Error(`the clock ran out and nothing changed: ${stepOf(after)}`);
      clockRuleHolds(state, after);
    },
  } satisfies Sent;
});
const clockMove = fc.constant(clockRuns);

// The gap move 3 times: a turn needs a lock-in, so games move on; the ask move twice: it is a step of every turn of a
// phone; out of turn is a small share
export const turnMoves: fc.Arbitrary<SimCommand>[] = [
  gapMove,
  gapMove,
  gapMove,
  askMove,
  askMove,
  outOfTurnMove,
  nextMove,
  clockMove,
];
