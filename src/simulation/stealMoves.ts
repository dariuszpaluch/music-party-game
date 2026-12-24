import fc from 'fast-check';

import type { GameState } from '../server/game/state';
import { toPlacing } from './endMoves';
import { move, type Sent, type SimCommand } from './harness';
import { fits, revealGivesCardOnce } from './reveals';
import {
  claimChange,
  confirmedStealChange,
  mayClaim,
  mayConfirmSteal,
  mayPass,
  passChange,
  stealIsOn,
  thiefClockChange,
  thiefSelectionChange,
  windowOf,
} from './stealRules';
import {
  activeTimeline,
  actorsOf,
  canSendAs,
  isBetweenEqualYears,
  mayChoosePosition,
  positionChange,
  sendAs,
  sendPosition,
  type PlayerRoute,
} from './turnMoves';
import { undoAfter } from './undoMoves';

/** `able`: looks for a player who may press, so most presses are accepted. The others are raw. */
export const claim = (player: number, able: boolean): SimCommand =>
  move(`claim(player=${player}${able ? ', able' : ''})`, async (sim, state) => {
    const actors = actorsOf(sim, state);
    const ableJoinedPlayers = actors.filter(({ playerId }) => mayClaim(state, playerId));

    if (able && !ableJoinedPlayers.length) {
      return null;
    }

    const who = able ? ableJoinedPlayers[player % ableJoinedPlayers.length] : actors[player % actors.length];
    const res = await sendAs(sim, state, who.playerId, 'claim');

    return {
      res,
      expect: mayClaim(state, who.playerId) ? 'ok' : 'refused',
      changes: claimChange(who.playerId),
    } satisfies Sent;
  });
const claimMove = fc.record({ player: fc.nat(), able: fc.boolean() }).map(({ player, able }) => claim(player, able));

export const pass = (player: number, able: boolean): SimCommand =>
  move(`pass(player=${player}${able ? ', able' : ''})`, async (sim, state) => {
    const ableJoinedPlayers = sim.joinedPlayers.filter(({ playerId }) => mayPass(state, playerId));

    if (!sim.joinedPlayers.length || (able && !ableJoinedPlayers.length)) {
      return null;
    }

    const who = (able ? ableJoinedPlayers : sim.joinedPlayers)[
      player % (able ? ableJoinedPlayers : sim.joinedPlayers).length
    ];
    const res = await sendAs(sim, state, who.playerId, 'pass');

    return {
      res,
      expect: mayPass(state, who.playerId) ? 'ok' : 'refused',
      changes: passChange(who.playerId),
    } satisfies Sent;
  });
const passMove = fc.record({ player: fc.nat(), able: fc.boolean() }).map(({ player, able }) => pass(player, able));

const choosablePositions = (state: GameState): number[] => {
  const timeline = activeTimeline(state);

  return Array.from({ length: timeline.length + 1 }, (_, position) => position).filter(
    (position) => !isBetweenEqualYears(timeline, position),
  );
};

const MOVE_OF_THIEF = {
  thiefSelection: { route: 'selectSteal', changes: (_who, position) => thiefSelectionChange(position) },
  thiefConfirmedSelection: { route: 'steal', changes: confirmedStealChange },
} satisfies Record<
  string,
  { route: PlayerRoute; changes: (who: string, position: number) => NonNullable<Sent['changes']> }
>;

/** The server takes a tap of the thief exactly when it takes the Confirmed selection. The host has no tap to send. */
const thiefMove = (name: keyof typeof MOVE_OF_THIEF): fc.Arbitrary<SimCommand> =>
  fc
    .record({
      player: fc.oneof({ arbitrary: fc.constant(undefined), weight: 3 }, { arbitrary: fc.nat(), weight: 1 }),
      position: fc.oneof(
        { arbitrary: fc.constant('right' as const), weight: 1 },
        { arbitrary: fc.nat({ max: 20 }), weight: 2 },
      ),
      valid: fc.boolean(),
    })
    .map(({ player, position: choice, valid }) =>
      move(
        `${name}(${player === undefined ? 'thief' : `player=${player}`}, position=${choice}${valid ? ', valid' : ''})`,
        async (sim, state) => {
          const { route, changes } = MOVE_OF_THIEF[name];
          const turn = windowOf(state);
          const timeline = activeTimeline(state);
          const thiefId = state.players.find(({ id }) => id === turn?.thief?.playerId)?.id;

          if (valid && !(turn?.thief?.selecting && thiefId)) {
            return null;
          }

          const actors = actorsOf(sim, state);
          const who = player === undefined ? (thiefId ?? actors[0].playerId) : actors[player % actors.length].playerId;

          if (!canSendAs(sim, who, route)) {
            return null;
          }

          const year = state.table?.turn.card.year ?? 0;
          const rightPosition = timeline.filter((card) => card.year <= year).length;
          const chosen = choice === 'right' ? rightPosition : choice % (timeline.length + 2);
          const free = choosablePositions(state).filter((other) => other !== turn?.position);
          const position = valid ? (free.find((other) => other >= chosen) ?? free[0]) : chosen;

          const res = await sendAs(sim, state, who, route, { position });

          return {
            res,
            expect: mayConfirmSteal(state, who, position) ? 'ok' : 'refused',
            changes: changes(who, position),
          } satisfies Sent;
        },
      ),
    );

export const windowEnds = move('stealWindowEnds', async (sim, state) => {
  const turn = windowOf(state);

  if (!turn || turn.thief?.selecting || !(await sim.clockRunsOut())) {
    return null;
  }

  return { expect: 'ok', changes: revealGivesCardOnce } satisfies Sent;
});
const windowEndsMove = fc.constant(windowEnds);

const wrongPositions = (state: GameState): number[] => {
  const timeline = activeTimeline(state);
  const year = state.table?.turn.card.year ?? 0;

  return choosablePositions(state).filter((position) => !fits(timeline, position, year));
};

/** `min`: the wrong positions the timeline must have (2: a thief could select another wrong one). */
export const wrongAnswer = (min: number) =>
  move('wrongAnswer', async (sim, state) => {
    const wrong = wrongPositions(state);

    if (!mayChoosePosition(state, wrong[0] ?? Infinity) || wrong.length < min) {
      return null;
    }

    const res = await sendPosition(sim, state, 'answer', { position: wrong[0] });

    return { res, expect: 'ok', changes: positionChange('answer', wrong[0]) } satisfies Sent;
  });

export const thiefConfirmsSelection = (right: boolean) =>
  move(right ? 'rightSteal' : 'wrongSteal', async (sim, state) => {
    const turn = windowOf(state);
    const thief = state.players.find(({ id }) => id === turn?.thief?.playerId);
    const timeline = activeTimeline(state);
    const positions = right
      ? choosablePositions(state).filter((position) => fits(timeline, position, turn?.card.year ?? 0))
      : wrongPositions(state);
    const position = positions.find((other) => other !== turn?.position);

    if (!turn?.thief?.selecting || !thief || position === undefined) {
      return null;
    }

    const res = await sendAs(sim, state, thief.id, 'steal', { position });

    return { res, expect: 'ok', changes: stealIsOn(position) } satisfies Sent;
  });

/** The thief taps the first free Position before the Confirmed selection. A Phoneless thief has no taps. */
const thiefTapsFirst = move('thiefSelection', async (sim, state) => {
  const turn = windowOf(state);
  const thiefId = state.players.find(({ id }) => id === turn?.thief?.playerId)?.id;
  const position = choosablePositions(state).find((other) => other !== turn?.position);

  if (!turn?.thief?.selecting || !thiefId || position === undefined || !canSendAs(sim, thiefId, 'selectSteal')) {
    return null;
  }

  const res = await sendAs(sim, state, thiefId, 'selectSteal', { position });

  return { res, expect: 'ok', changes: thiefSelectionChange(position) } satisfies Sent;
});

const thiefRun = (right: boolean): fc.Arbitrary<SimCommand> =>
  fc.constant({
    check: () => true,
    run: async (model, sim) => {
      for (const part of [
        toPlacing,
        wrongAnswer(right ? 1 : 2),
        claim(0, true),
        thiefTapsFirst,
        thiefConfirmsSelection(right),
        windowEnds,
      ]) {
        await part.run(model, sim);
      }
    },
    toString: () => (right ? 'rightThiefRun' : 'wrongThiefRun'),
  });

const passRun = fc.constant({
  check: () => true,
  run: async (model, sim) => {
    for (const part of [toPlacing, wrongAnswer(1), ...sim.joinedPlayers.map(() => pass(0, true))]) {
      await part.run(model, sim);
    }
  },
  toString: () => 'passRun',
} satisfies SimCommand);

const undonePassRun = fc.constant({
  check: () => true,
  run: async (model, sim) => {
    for (const part of [toPlacing, wrongAnswer(1), undoAfter(pass(0, true))]) {
      await part.run(model, sim);
    }
  },
  toString: () => 'undonePassRun',
} satisfies SimCommand);

const passDuringThiefSelectionRun = fc.constant({
  check: () => true,
  run: async (model, sim) => {
    for (const part of [toPlacing, wrongAnswer(2), claim(0, true), pass(0, true), thiefConfirmsSelection(false)]) {
      await part.run(model, sim);
    }
  },
  toString: () => 'passDuringThiefSelectionRun',
} satisfies SimCommand);

const thiefClockMove = fc.constant(
  move('thiefClockRunsOut', async (sim, state) => {
    const turn = windowOf(state);

    if (!turn?.thief?.selecting || !(await sim.clockRunsOut())) {
      return null;
    }

    return { expect: 'ok', changes: thiefClockChange } satisfies Sent;
  }),
);

export const stealMoves: fc.Arbitrary<SimCommand>[] = [
  claimMove,
  claimMove,
  passMove,
  thiefMove('thiefSelection'),
  thiefMove('thiefConfirmedSelection'),
  thiefMove('thiefConfirmedSelection'),
  fc.oneof(
    { arbitrary: windowEndsMove, weight: 3 },
    { arbitrary: thiefRun(false), weight: 1 },
    { arbitrary: thiefRun(true), weight: 1 },
    { arbitrary: passRun, weight: 1 },
    { arbitrary: undonePassRun, weight: 1 },
    { arbitrary: passDuringThiefSelectionRun, weight: 1 },
  ),
  thiefClockMove,
];
