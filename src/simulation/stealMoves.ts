import fc from 'fast-check';

import type { GameState, Turn } from '../server/game/state';
import { STEAL_COST } from '../shared/game';
import { toPlacing } from './endMoves';
import { move, type Invariant, type Sent, type SimCommand } from './harness';
import { fits, noOneLeftAfterThief, revealGivesCardOnce } from './reveals';
import { tokensOf } from './tokenRules';
import { activeTimeline, actorsOf, positionChange, mayChoosePosition, sendAs, sendPosition } from './turnMoves';

const windowOf = (state: GameState): Turn | undefined => {
  const table = state.phase === 'playing' ? state.table : null;

  return table && !table.paused && table.turn.step === 'stealing' ? table.turn : undefined;
};

const withThiefConfirmedSelection = (state: GameState, playerId: string, position: number): GameState =>
  state.table
    ? { ...state, table: { ...state.table, turn: { ...state.table.turn, steals: [{ playerId, position }] } } }
    : state;

/** At most one thief per window: a Confirmed selection belongs to the thief, and the thief is not the active player. */
export const oneThiefPerWindow: Invariant = ({ table }) => {
  const turn = table?.turn;

  if (!turn) {
    return;
  }

  if (turn.steals.length > 1) {
    throw new Error(`${turn.steals.length} steals in one window`);
  }

  if (turn.steals.some(({ playerId }) => playerId !== turn.thief?.playerId)) {
    throw new Error(`a steal of ${turn.steals[0].playerId}, but the thief is ${turn.thief?.playerId}`);
  }

  if (turn.thief?.playerId === turn.playerId) {
    throw new Error('the active player is the thief');
  }
};

/**
 * After the Answer (sent, or the end of the Answer step) the steal window opens only in a game that has one, and
 * only when another player has a token to steal with. Else the card is revealed at once.
 */
export const stealWindowOpens: Invariant = ({ table }, sim, before) => {
  const [was, turn] = [before?.phase === 'playing' ? before.table?.turn : undefined, table?.turn];
  const answered = !!before && !!was && !!turn && was.card.spotifyId === turn.card.spotifyId && was.step === 'placing';
  const endsTheTurnWithoutAnswer = sim.lastMove === 'undo' || sim.lastMove === 'remove';

  if (!answered || endsTheTurnWithoutAnswer || turn.step === 'placing') {
    return;
  }

  if (turn.outcome === 'timeout') {
    return;
  }

  const someoneCanSteal = before.players.some(({ id, tokens }) => id !== was.playerId && tokens >= STEAL_COST);
  const opens = sim.stealWindow && someoneCanSteal;

  if ((turn.step === 'stealing') !== opens) {
    throw new Error(
      `after the Answer the turn is ${turn.step}, but with ${sim.stealWindow ? 'a' : 'no'} steal window and ${someoneCanSteal ? 'a' : 'no'} player who can steal it must ${opens ? 'open a window' : 'reveal at once'}`,
    );
  }
};

const claimChange =
  (thiefId: string): NonNullable<Sent['changes']> =>
  (before, after) => {
    const { thief, stealWindow, clock } = after.table?.turn ?? {};

    if (thief?.playerId !== thiefId || !thief.selecting) {
      throw new Error(`the thief is ${thief?.playerId}`);
    }

    if (stealWindow?.endsAt !== null || clock?.name !== 'thiefSelection') {
      throw new Error(`the window is not frozen: ${stealWindow?.endsAt}, clock ${clock?.name}`);
    }

    for (const { id } of before.players) {
      const paid = tokensOf(before, id) - tokensOf(after, id);

      if (paid !== (id === thiefId ? STEAL_COST : 0)) {
        throw new Error(`${id} paid ${paid} tokens`);
      }
    }
  };

/** `able`: looks for a player who may press, so most presses are accepted. The others are raw. */
export const claim = (player: number, able: boolean): SimCommand =>
  move(`claim(player=${player}${able ? ', able' : ''})`, async (sim, state) => {
    const open = windowOf(state);
    const mayClaim = ({ playerId }: { playerId: string }): boolean =>
      !!open &&
      playerId !== open.playerId &&
      !open.thief &&
      !open.passed.includes(playerId) &&
      tokensOf(state, playerId) >= STEAL_COST;
    const actors = actorsOf(sim, state);
    const ableJoinedPlayers = actors.filter(mayClaim);

    if (able && !ableJoinedPlayers.length) {
      return null;
    }

    const who = able ? ableJoinedPlayers[player % ableJoinedPlayers.length] : actors[player % actors.length];
    const res = await sendAs(sim, state, who.playerId, 'claim');

    return { res, expect: mayClaim(who) ? 'ok' : 'refused', changes: claimChange(who.playerId) } satisfies Sent;
  });
const claimMove = fc.record({ player: fc.nat(), able: fc.boolean() }).map(({ player, able }) => claim(player, able));

export const passCounts = { early: 0, afterThief: 0 };

/**
 * The pass that leaves nobody who can still steal (and no thief selecting) reveals at once. A Phoneless player that
 * has a token keeps the window open.
 */
export const pass = (player: number, able: boolean): SimCommand =>
  move(`pass(player=${player}${able ? ', able' : ''})`, async (sim, state) => {
    const open = windowOf(state);
    const mayPass = (playerId: string): boolean =>
      !!open &&
      state.players.some(({ id }) => id === playerId) &&
      playerId !== open.playerId &&
      open.thief?.playerId !== playerId &&
      !open.passed.includes(playerId) &&
      tokensOf(state, playerId) >= STEAL_COST;
    const ableJoinedPlayers = sim.joinedPlayers.filter(({ playerId }) => mayPass(playerId));

    if (!sim.joinedPlayers.length || (able && !ableJoinedPlayers.length)) {
      return null;
    }

    const who = (able ? ableJoinedPlayers : sim.joinedPlayers)[
      player % (able ? ableJoinedPlayers : sim.joinedPlayers).length
    ];
    const accepted = mayPass(who.playerId);
    const nobodyCanStealAnyMore =
      accepted &&
      !open?.thief?.selecting &&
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

        if (nobodyCanStealAnyMore) {
          passCounts.early += 1;

          if (now?.step !== 'revealed') {
            throw new Error(`everybody passed, but the turn is ${now?.step}`);
          }

          revealGivesCardOnce(before, after);

          return;
        }

        if (now?.step !== 'stealing' || !now.passed.includes(who.playerId)) {
          throw new Error(`the pass of ${who.playerId} is not in the open window (${now?.step})`);
        }

        if (before.players.some(({ id }) => tokensOf(before, id) !== tokensOf(after, id))) {
          throw new Error('a pass changed tokens');
        }
      },
    } satisfies Sent;
  });
const passMove = fc.record({ player: fc.nat(), able: fc.boolean() }).map(({ player, able }) => pass(player, able));

const thiefConfirmedSelectionMove = fc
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
      `thiefConfirmedSelection(${player === undefined ? 'thief' : `player=${player}`}, position=${choice}${valid ? ', valid' : ''})`,
      async (sim, state) => {
        const turn = windowOf(state);
        const timeline = activeTimeline(state);
        const thiefId = state.players.find(({ id }) => id === turn?.thief?.playerId)?.id;

        if (valid && !(turn?.thief?.selecting && thiefId)) {
          return null;
        }

        const actors = actorsOf(sim, state);
        const who = player === undefined ? (thiefId ?? actors[0].playerId) : actors[player % actors.length].playerId;
        const year = state.table?.turn.card.year ?? 0;
        const rightPosition = timeline.filter((card) => card.year <= year).length;
        let position = choice === 'right' ? rightPosition : choice % (timeline.length + 2);

        if (valid && position > timeline.length) {
          position = 0;
        }

        if (valid && position === turn?.position) {
          position = (position + 1) % (timeline.length + 1);
        }

        const may =
          !!turn &&
          turn.thief?.playerId === who &&
          state.players.some(({ id }) => id === who) &&
          turn.thief.selecting &&
          position <= timeline.length &&
          position !== turn.position;
        const ends = may && noOneLeftAfterThief(state, turn);
        const res = await sendAs(sim, state, who, 'steal', { position });

        return {
          res,
          expect: may ? 'ok' : 'refused',
          changes: (before, after) => {
            const now = after.table?.turn;

            if (ends) {
              passCounts.afterThief += 1;

              if (now?.step !== 'revealed') {
                throw new Error(`the last thief confirmed, but the turn is ${now?.step}`);
              }

              revealGivesCardOnce(withThiefConfirmedSelection(before, who, position), after);

              return;
            }

            if (now?.steals.length !== 1 || now.steals[0].position !== position || now.steals[0].playerId !== who) {
              throw new Error(`the steals are ${JSON.stringify(now?.steals)}, not ${who} on ${position}`);
            }

            if (
              now.thief?.selecting !== false ||
              (now.stealWindow?.endsAt ?? null) === null ||
              now.step !== 'stealing'
            ) {
              throw new Error('the window did not run on after the Confirmed selection');
            }

            if (tokensOf(after, who) !== tokensOf(before, who)) {
              throw new Error('the Confirmed selection changed tokens');
            }
          },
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

  return Array.from({ length: timeline.length + 1 }, (_, position) => position).filter(
    (position) => !fits(timeline, position, year),
  );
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
      ? Array.from({ length: timeline.length + 1 }, (_, position) => position).filter((position) =>
          fits(timeline, position, turn?.card.year ?? 0),
        )
      : wrongPositions(state);
    const position = positions.find((other) => other !== turn?.position);

    if (!turn?.thief?.selecting || !thief || position === undefined) {
      return null;
    }

    const res = await sendAs(sim, state, thief.id, 'steal', { position });

    return {
      res,
      expect: 'ok',
      changes: (_before, after) => {
        if (after.table?.turn.steals[0]?.position !== position) {
          throw new Error(`the steal is not on the position ${position}`);
        }
      },
    } satisfies Sent;
  });

const thiefRun = (right: boolean): fc.Arbitrary<SimCommand> =>
  fc.constant({
    check: () => true,
    run: async (model, sim) => {
      for (const part of [
        toPlacing,
        wrongAnswer(right ? 1 : 2),
        claim(0, true),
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

    const ends = noOneLeftAfterThief(state, turn);

    return {
      expect: 'ok',
      changes: (before, after) => {
        const now = after.table?.turn;

        if (ends) {
          passCounts.afterThief += 1;

          if (now?.step !== 'revealed') {
            throw new Error(`the last thief timed out, but the turn is ${now?.step}`);
          }

          revealGivesCardOnce(before, after);

          return;
        }

        if (now?.step !== 'stealing' || now.thief?.selecting !== false || (now.stealWindow?.endsAt ?? null) === null) {
          throw new Error(`the window did not run on: step ${now?.step}, selecting ${now?.thief?.selecting}`);
        }

        if (now.steals.length) {
          throw new Error('a thief who ran out of time got a Confirmed selection');
        }

        const thiefId = turn.thief?.playerId ?? '';

        if (before.players.some(({ id }) => id === thiefId) && tokensOf(after, thiefId) !== tokensOf(before, thiefId)) {
          throw new Error('the tokens of the thief changed with the clock');
        }
      },
    } satisfies Sent;
  }),
);

export const stealMoves: fc.Arbitrary<SimCommand>[] = [
  claimMove,
  claimMove,
  passMove,
  thiefConfirmedSelectionMove,
  thiefConfirmedSelectionMove,
  fc.oneof(
    { arbitrary: windowEndsMove, weight: 3 },
    { arbitrary: thiefRun(false), weight: 1 },
    { arbitrary: thiefRun(true), weight: 1 },
    { arbitrary: passRun, weight: 1 },
    { arbitrary: passDuringThiefSelectionRun, weight: 1 },
  ),
  thiefClockMove,
];
