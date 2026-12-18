import fc from 'fast-check';

import type { GameState, Turn } from '../server/game/state';
import { STEAL_COST } from '../shared/game';
import { toGuessing } from './endMoves';
import { move, type Invariant, type Sent, type SimCommand } from './harness';
import { fits, noOneLeftAfterThief, revealGivesCardOnce } from './reveals';
import { tokensOf } from './tokenRules';
import { activeTimeline, actorsOf, gapChange, mayChooseGap, sendAs, sendGap } from './turnMoves';

const windowOf = (state: GameState): Turn | undefined => {
  const table = state.phase === 'playing' ? state.table : null;

  return table && !table.paused && table.turn.step === 'stealing' ? table.turn : undefined;
};

const withPick = (state: GameState, playerId: string, gap: number): GameState =>
  state.table
    ? { ...state, table: { ...state.table, turn: { ...state.table.turn, steals: [{ playerId, gap }] } } }
    : state;

/** At most one thief per window: a pick belongs to the thief, and the thief is not the active player. */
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
 * After the lock-in (a lock-in or the end of the title step) the steal window opens only in a game that has one, and
 * only when another player has a token to steal with. Else the card is revealed at once.
 */
export const stealWindowOpens: Invariant = ({ table }, sim, before) => {
  const [was, turn] = [before?.phase === 'playing' ? before.table?.turn : undefined, table?.turn];
  const locked = !!before && !!was && !!turn && was.card.trackId === turn.card.trackId && was.step === 'guessing';
  const endsTheTurnWithoutLockIn = sim.lastMove === 'undo' || sim.lastMove === 'remove';

  if (!locked || endsTheTurnWithoutLockIn || turn.step === 'guessing') {
    return;
  }

  if (turn.outcome === 'timeout') {
    return;
  }

  const challenger = before.players.some(({ id, tokens }) => id !== was.playerId && tokens >= STEAL_COST);
  const opens = sim.stealWindow && challenger;

  if ((turn.step === 'stealing') !== opens) {
    throw new Error(
      `after the lock-in the turn is ${turn.step}, but with ${sim.stealWindow ? 'a' : 'no'} steal window and ${challenger ? 'a' : 'no'} challenger with a token it must ${opens ? 'open a window' : 'reveal at once'}`,
    );
  }
};

const claimChange =
  (thiefId: string): NonNullable<Sent['changes']> =>
  (before, after) => {
    const { thief, stealEndsAt, clock } = after.table?.turn ?? {};

    if (thief?.playerId !== thiefId || !thief.picking) {
      throw new Error(`the thief is ${thief?.playerId}`);
    }

    if (stealEndsAt !== null || clock?.name !== 'thiefPick') {
      throw new Error(`the window is not frozen: ${stealEndsAt}, clock ${clock?.name}`);
    }

    for (const { id } of before.players) {
      const paid = tokensOf(before, id) - tokensOf(after, id);

      if (paid !== (id === thiefId ? STEAL_COST : 0)) {
        throw new Error(`${id} paid ${paid} tokens`);
      }
    }
  };

/** `able`: looks for a challenger who may press, so most presses are accepted. The others are raw. */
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
 * The pass that leaves nobody who can still steal (and no thief picking) reveals at once. A Phoneless player that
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

const stealPickMove = fc
  .record({
    player: fc.oneof({ arbitrary: fc.constant(undefined), weight: 3 }, { arbitrary: fc.nat(), weight: 1 }),
    gap: fc.oneof(
      { arbitrary: fc.constant('right' as const), weight: 1 },
      { arbitrary: fc.nat({ max: 20 }), weight: 2 },
    ),
    valid: fc.boolean(),
  })
  .map(({ player, gap: choice, valid }) =>
    move(
      `stealPick(${player === undefined ? 'thief' : `player=${player}`}, gap=${choice}${valid ? ', valid' : ''})`,
      async (sim, state) => {
        const turn = windowOf(state);
        const timeline = activeTimeline(state);
        const thiefId = state.players.find(({ id }) => id === turn?.thief?.playerId)?.id;

        if (valid && !(turn?.thief?.picking && thiefId)) {
          return null;
        }

        const actors = actorsOf(sim, state);
        const who = player === undefined ? (thiefId ?? actors[0].playerId) : actors[player % actors.length].playerId;
        const year = state.table?.turn.card.year ?? 0;
        const rightGap = timeline.filter((card) => card.year <= year).length;
        let gap = choice === 'right' ? rightGap : choice % (timeline.length + 2);

        if (valid && gap > timeline.length) {
          gap = 0;
        }

        if (valid && gap === turn?.gap) {
          gap = (gap + 1) % (timeline.length + 1);
        }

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

            if (ends) {
              passCounts.afterThief += 1;

              if (now?.step !== 'revealed') {
                throw new Error(`the last thief picked, but the turn is ${now?.step}`);
              }

              revealGivesCardOnce(withPick(before, who, gap), after);

              return;
            }

            if (now?.steals.length !== 1 || now.steals[0].gap !== gap || now.steals[0].playerId !== who) {
              throw new Error(`the steals are ${JSON.stringify(now?.steals)}, not ${who} on ${gap}`);
            }

            if (now.thief?.picking !== false || now.stealEndsAt === null || now.step !== 'stealing') {
              throw new Error('the window did not run on after the pick');
            }

            if (tokensOf(after, who) !== tokensOf(before, who)) {
              throw new Error('the pick changed tokens');
            }
          },
        } satisfies Sent;
      },
    ),
  );

export const windowEnds = move('stealWindowEnds', async (sim, state) => {
  const turn = windowOf(state);

  if (!turn || turn.thief?.picking || !(await sim.clockRunsOut())) {
    return null;
  }

  return { expect: 'ok', changes: revealGivesCardOnce } satisfies Sent;
});
const windowEndsMove = fc.constant(windowEnds);

const wrongGaps = (state: GameState): number[] => {
  const timeline = activeTimeline(state);
  const year = state.table?.turn.card.year ?? 0;

  return Array.from({ length: timeline.length + 1 }, (_, gap) => gap).filter((gap) => !fits(timeline, gap, year));
};

/** `min`: the wrong gaps the timeline must have (2: a thief could pick another wrong one). */
export const wrongLock = (min: number) =>
  move('wrongLock', async (sim, state) => {
    const wrong = wrongGaps(state);

    if (!mayChooseGap(state, wrong[0] ?? Infinity) || wrong.length < min) {
      return null;
    }

    const res = await sendGap(sim, state, 'lock-in', { gap: wrong[0] });

    return { res, expect: 'ok', changes: gapChange('lock-in', wrong[0]) } satisfies Sent;
  });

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

    if (!turn?.thief?.picking || !thief || gap === undefined) {
      return null;
    }

    const res = await sendAs(sim, state, thief.id, 'steal', { gap });

    return {
      res,
      expect: 'ok',
      changes: (_before, after) => {
        if (after.table?.turn.steals[0]?.gap !== gap) {
          throw new Error(`the steal is not on the gap ${gap}`);
        }
      },
    } satisfies Sent;
  });

const thiefRun = (right: boolean): fc.Arbitrary<SimCommand> =>
  fc.constant({
    check: () => true,
    run: async (model, sim) => {
      for (const part of [toGuessing, wrongLock(right ? 1 : 2), claim(0, true), thiefPicks(right), windowEnds]) {
        await part.run(model, sim);
      }
    },
    toString: () => (right ? 'rightThiefRun' : 'wrongThiefRun'),
  });

const passRun = fc.constant({
  check: () => true,
  run: async (model, sim) => {
    for (const part of [toGuessing, wrongLock(1), ...sim.joinedPlayers.map(() => pass(0, true))]) {
      await part.run(model, sim);
    }
  },
  toString: () => 'passRun',
} satisfies SimCommand);

const passDuringPickRun = fc.constant({
  check: () => true,
  run: async (model, sim) => {
    for (const part of [toGuessing, wrongLock(2), claim(0, true), pass(0, true), thiefPicks(false)]) {
      await part.run(model, sim);
    }
  },
  toString: () => 'passDuringPickRun',
} satisfies SimCommand);

const thiefClockMove = fc.constant(
  move('thiefClockRunsOut', async (sim, state) => {
    const turn = windowOf(state);

    if (!turn?.thief?.picking || !(await sim.clockRunsOut())) {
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

        if (now?.step !== 'stealing' || now.thief?.picking !== false || now.stealEndsAt === null) {
          throw new Error(`the window did not run on: step ${now?.step}, picking ${now?.thief?.picking}`);
        }

        if (now.steals.length) {
          throw new Error('a thief who ran out of time got a pick');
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
