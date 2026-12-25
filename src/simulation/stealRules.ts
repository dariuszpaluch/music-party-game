import { isDeepStrictEqual } from 'util';

import type { GameState, StealingTurn } from '../server/game/state';
import { STEAL_COST } from '../shared/game';
import type { Invariant, Sent } from './harness';
import { isCountedAsPassed, noOneLeftAfterThief, revealGivesCardOnce, windowMustEnd } from './reveals';
import { tokensOf } from './tokenRules';
import { activeTimeline, isBetweenEqualYears } from './turnMoves';

export const passCounts = { early: 0, afterThief: 0 };

/** The turn of an open steal window. Undefined also in a paused game. */
export const windowOf = (state: GameState): StealingTurn | undefined => {
  const table = state.phase === 'playing' ? state.table : null;

  return table && !table.paused && table.turn.step === 'stealing' ? table.turn : undefined;
};

const withThiefConfirmedSelection = (state: GameState, playerId: string, position: number): GameState =>
  state.phase === 'playing' && state.table.turn.step === 'stealing'
    ? { ...state, table: { ...state.table, turn: { ...state.table.turn, steals: [{ playerId, position }] } } }
    : state;

export const thiefOf = ({ table }: GameState): StealingTurn['thief'] =>
  table?.turn.step === 'stealing' ? table.turn.thief : null;

export const thiefIdOf = (state: GameState): string | undefined => thiefOf(state)?.playerId;

/** At most one thief per window: a Confirmed selection belongs to the thief, and the thief is not the active player. */
export const oneThiefPerWindow: Invariant = ({ table }) => {
  const turn = table?.turn;

  if (!turn || !('steals' in turn)) {
    return;
  }

  if (turn.steals.length > 1) {
    throw new Error(`${turn.steals.length} steals in one window`);
  }

  if (turn.steals.some(({ playerId }) => playerId === turn.playerId)) {
    throw new Error('the active player stole');
  }

  if (turn.step !== 'stealing') {
    return;
  }

  if (turn.steals.some(({ playerId }) => playerId !== turn.thief?.playerId)) {
    throw new Error(`a steal of ${turn.steals[0].playerId}, but the thief is ${turn.thief?.playerId}`);
  }

  if (turn.thief?.playerId === turn.playerId) {
    throw new Error('the active player is the thief');
  }

  if (!turn.thief?.selecting && (turn.thief?.selection ?? null) !== null) {
    throw new Error(`the thief is done, but the Selection ${turn.thief?.selection} is still there`);
  }
};

/**
 * After the Answer (sent, or the end of the Answer step) the steal window opens only in a game that has one, and
 * only when another player has a token to steal with (in a tie-break: another tied leader). Else the card is revealed at once.
 */
export const stealWindowOpens: Invariant = ({ table }, sim, before) => {
  const [was, turn] = [before?.phase === 'playing' ? before.table.turn : undefined, table?.turn];
  const answered = !!before && !!was && !!turn && was.card.spotifyId === turn.card.spotifyId && was.step === 'placing';
  const endsTheTurnWithoutAnswer = sim.lastMove === 'undo' || sim.lastMove === 'remove';

  if (!answered || endsTheTurnWithoutAnswer || turn.step === 'placing') {
    return;
  }

  if (turn.step === 'revealed' && turn.outcome === 'timeout') {
    return;
  }

  const tieBreak = before.table?.tieBreak;
  const someoneCanSteal = before.players.some(
    ({ id, tokens }) => id !== was.playerId && tokens >= STEAL_COST && (!tieBreak || tieBreak.includes(id)),
  );
  const opens = sim.stealWindow && someoneCanSteal;

  if ((turn.step === 'stealing') !== opens) {
    throw new Error(
      `after the Answer the turn is ${turn.step}, but with ${sim.stealWindow ? 'a' : 'no'} steal window and ${someoneCanSteal ? 'a' : 'no'} player who can steal it must ${opens ? 'open a window' : 'reveal at once'}`,
    );
  }
};

/** No move leaves a running window that nobody can steal in. */
export const openWindowHasAPossibleThief: Invariant = (state) => {
  if (windowMustEnd(state)) {
    throw new Error('the steal window is open, but nobody can steal');
  }
};

export const mayClaim = (state: GameState, playerId: string): boolean => {
  const open = windowOf(state);

  return (
    !!open &&
    playerId !== open.playerId &&
    !open.thief &&
    !isCountedAsPassed(state.table!, open, playerId) &&
    tokensOf(state, playerId) >= STEAL_COST
  );
};

export const claimChange =
  (thiefId: string): NonNullable<Sent['changes']> =>
  (before, after) => {
    const turn = after.table?.turn;

    if (turn?.step !== 'stealing') {
      throw new Error(`the turn is ${turn?.step}, not in the steal window`);
    }

    const { thief, stealWindow, clock } = turn;

    if (thief?.playerId !== thiefId || !thief.selecting) {
      throw new Error(`the thief is ${thief?.playerId}`);
    }

    if (stealWindow.endsAt !== null || clock?.name !== 'thiefSelection') {
      throw new Error(`the window is not frozen: ${stealWindow.endsAt}, clock ${clock?.name}`);
    }

    for (const { id } of before.players) {
      const paid = tokensOf(before, id) - tokensOf(after, id);

      if (paid !== (id === thiefId ? STEAL_COST : 0)) {
        throw new Error(`${id} paid ${paid} tokens`);
      }
    }
  };

export const mayPass = (state: GameState, playerId: string): boolean => {
  const open = windowOf(state);

  return (
    !!open &&
    playerId !== open.playerId &&
    open.thief?.playerId !== playerId &&
    !isCountedAsPassed(state.table!, open, playerId) &&
    tokensOf(state, playerId) >= STEAL_COST
  );
};

const withPass = (state: GameState, playerId: string): GameState =>
  state.phase === 'playing' && state.table.turn.step === 'stealing'
    ? {
        ...state,
        table: {
          ...state.table,
          turn: {
            ...state.table.turn,
            passed: [...state.table.turn.passed, playerId],
          },
        },
      }
    : state;

/**
 * The pass that leaves nobody who can still steal (and no thief selecting) reveals at once. A Phoneless player that
 * has a token keeps the window open.
 */
export const passChange =
  (playerId: string): NonNullable<Sent['changes']> =>
  (before, after) => {
    const now = after.table?.turn;

    if (windowMustEnd(withPass(before, playerId))) {
      passCounts.early += 1;

      if (now?.step !== 'revealed') {
        throw new Error(`everybody passed, but the turn is ${now?.step}`);
      }

      revealGivesCardOnce(before, after);

      return;
    }

    if (now?.step !== 'stealing' || !now.passed.includes(playerId)) {
      throw new Error(`the pass of ${playerId} is not in the open window (${now?.step})`);
    }

    if (before.players.some(({ id }) => tokensOf(before, id) !== tokensOf(after, id))) {
      throw new Error('a pass changed tokens');
    }
  };

export const mayConfirmSteal = (state: GameState, playerId: string, position: number): boolean => {
  const open = windowOf(state);

  return (
    !!open?.thief?.selecting &&
    open.thief.playerId === playerId &&
    state.players.some(({ id }) => id === playerId) &&
    position <= activeTimeline(state).length &&
    !isBetweenEqualYears(activeTimeline(state), position) &&
    position !== open.position
  );
};

/** A tap of the thief changes only the Selection: no token, no clock, no step. */
export const thiefSelectionChange =
  (position: number): NonNullable<Sent['changes']> =>
  (before, after) => {
    const turn = before.table?.turn;
    const wasThief = thiefOf(before);
    const thief = wasThief && { ...wasThief, selection: position };
    const expected = { ...before, table: before.table && { ...before.table, turn: { ...turn, thief } } };

    if (!isDeepStrictEqual(after, expected)) {
      throw new Error(`the tap on ${position} changed more than the Selection: ${JSON.stringify(after.table?.turn)}`);
    }
  };

const windowEndsAfterThief = (state: GameState): boolean => {
  const open = windowOf(state);

  return !!open && noOneLeftAfterThief(state, open);
};

export const confirmedStealChange =
  (thiefId: string, position: number): NonNullable<Sent['changes']> =>
  (before, after) => {
    const now = after.table?.turn;

    if (windowEndsAfterThief(before)) {
      passCounts.afterThief += 1;

      if (now?.step !== 'revealed') {
        throw new Error(`the last thief confirmed, but the turn is ${now?.step}`);
      }

      revealGivesCardOnce(withThiefConfirmedSelection(before, thiefId, position), after);

      return;
    }

    if (now?.step !== 'stealing') {
      throw new Error(`the turn is ${now?.step}, not in the steal window`);
    }

    if (now.steals.length !== 1 || now.steals[0].position !== position || now.steals[0].playerId !== thiefId) {
      throw new Error(`the steals are ${JSON.stringify(now.steals)}, not ${thiefId} on ${position}`);
    }

    if (now.thief?.selecting !== false || now.stealWindow.endsAt === null) {
      throw new Error('the window did not run on after the Confirmed selection');
    }

    if (tokensOf(after, thiefId) !== tokensOf(before, thiefId)) {
      throw new Error('the Confirmed selection changed tokens');
    }
  };

export const stealIsOn =
  (position: number): NonNullable<Sent['changes']> =>
  (_before, after) => {
    const turn = after.table?.turn;

    if (!turn || !('steals' in turn) || turn.steals[0]?.position !== position) {
      throw new Error(`the steal is not on the position ${position}`);
    }
  };

/** A thief who runs out of time gets no Confirmed selection and no token back. */
export const thiefClockChange: NonNullable<Sent['changes']> = (before, after) => {
  const now = after.table?.turn;

  if (windowEndsAfterThief(before)) {
    passCounts.afterThief += 1;

    if (now?.step !== 'revealed') {
      throw new Error(`the last thief timed out, but the turn is ${now?.step}`);
    }

    revealGivesCardOnce(before, after);

    return;
  }

  if (now?.step !== 'stealing' || now.thief?.selecting !== false || now.stealWindow.endsAt === null) {
    throw new Error(`the window did not run on: step ${now?.step}, thief ${JSON.stringify(thiefOf(after))}`);
  }

  if (now.steals.length) {
    throw new Error('a thief who ran out of time got a Confirmed selection');
  }

  const thiefId = thiefIdOf(before) ?? '';

  if (before.players.some(({ id }) => id === thiefId) && tokensOf(after, thiefId) !== tokensOf(before, thiefId)) {
    throw new Error('the tokens of the thief changed with the clock');
  }
};
