import { STEAL_COST } from '../../shared/game';
import { freezeDeadline, isOver, resumeDeadline, startDeadline } from './deadline';
import { addTokens, changePlayer, findPlayer } from './players';
import { refuse } from './refusal';
import { clockSettingMs, stealShownMs } from './settings';
import { checkSpend } from './spendRules';
import type { GameState, PlayingGame, StealingTurn } from './state';
import { playerStealRefusal, checkStealWindow } from './stealWindow';
import { placingTurnOf, stealingTurnOf, unpausedTableOf, withTurn } from './table';
import { checkPosition, forNextStep, reveal } from './turn';

const canAnybodySteal = ({ table, players }: PlayingGame): boolean =>
  players.some((player) => playerStealRefusal(table, player) === null);

/** Runs after the Answer. Reveals at once when nobody can steal. A Steal window length of 0 or less means no window. */
export const startSteal = (state: PlayingGame, nowMs: number): PlayingGame => {
  const turn = placingTurnOf(state.table);
  const { position, ask, answer } = turn;
  const durationMs = clockSettingMs(state, 'steal');

  if (durationMs <= 0 || !canAnybodySteal(state)) {
    return reveal(state);
  }

  if (position === null || !answer) {
    return refuse('not-your-turn');
  }

  return withTurn(state, {
    ...forNextStep(turn),
    step: 'stealing',
    position,
    ask,
    answer,
    steals: [],
    stealWindow: startDeadline(durationMs, nowMs),
    thief: null,
    passed: [],
  });
};

/** The token is paid here. Works for any player id, so the host can steal for a Phoneless player. */
export const claimSteal = (state: PlayingGame, playerId: string, nowMs: number): PlayingGame => {
  checkSpend(state, { spend: 'steal', playerId, nowMs });
  const turn = stealingTurnOf(state.table);
  const paid = changePlayer(state, playerId, (player) => addTokens(player, -STEAL_COST));

  return withTurn(paid, {
    ...turn,
    thief: { playerId, selecting: true, selection: null },
    stealWindow: freezeDeadline(turn.stealWindow, nowMs),
  });
};

export const passSteal = (state: PlayingGame, playerId: string, nowMs: number): PlayingGame => {
  const table = unpausedTableOf(state);
  const checked = checkStealWindow(table.turn, findPlayer(state, playerId), nowMs);

  if (!checked.ok) {
    return refuse(checked.error);
  }

  const { turn, player } = checked;

  if (turn.thief?.playerId === playerId) {
    return refuse('already-stole');
  }

  const reason = playerStealRefusal(table, player);

  if (reason) {
    return refuse(reason);
  }

  return withTurn(state, { ...turn, passed: [...turn.passed, playerId] });
};

/**
 * False while a Thief at the table selects, after a Confirmed selection (`steal` sets how long the TV shows it), and in a
 * paused game. After a Thief with no Confirmed selection, true only when every other player has a phone.
 */
const isStealWindowOver = (state: PlayingGame): boolean => {
  const { paused, turn } = state.table;

  if (paused || turn.step !== 'stealing' || turn.steals.length > 0) {
    return false;
  }

  if (!turn.thief) {
    return !canAnybodySteal(state);
  }

  const isThiefSelecting = turn.thief.selecting && !!findPlayer(state, turn.thief.playerId);

  return !isThiefSelecting && state.players.every(({ id, phone }) => id === turn.playerId || phone);
};

/** Reveals when nobody can steal any more. `settleGame` runs it after every change, so a rule never calls it. */
export const endStealWindow = <Game extends GameState>(state: Game): Game | PlayingGame =>
  state.phase === 'playing' && isStealWindowOver(state) ? reveal(state) : state;

/** The time of the Thief is over with no Steal: the window runs again. */
const resumeWindow = (state: PlayingGame, turn: StealingTurn, nowMs: number): PlayingGame =>
  withTurn(state, {
    ...turn,
    thief: turn.thief && { ...turn.thief, selecting: false, selection: null },
    stealWindow: resumeDeadline(turn.stealWindow, nowMs),
  });

type ThiefPosition = { playerId: string; position: number; nowMs: number };

/** The Turn in which the Thief may choose the Position now. Refused when the Thief may not. */
const turnToSteal = (state: PlayingGame, { playerId, position, nowMs }: ThiefPosition): StealingTurn => {
  const turn = stealingTurnOf(unpausedTableOf(state));

  if (turn.thief?.playerId !== playerId) {
    return refuse('not-thief');
  }

  if (!findPlayer(state, playerId)) {
    return refuse('no-player');
  }

  if (!turn.thief.selecting) {
    return refuse(turn.steals.some((confirmed) => confirmed.playerId === playerId) ? 'already-stole' : 'time-over');
  }

  if (turn.clock && isOver(turn.clock, nowMs)) {
    return refuse('time-over');
  }

  checkPosition(state, position);

  return position === turn.position ? refuse('position-taken') : turn;
};

/** A tap of the Thief: only a Selection, which counts when the time runs out. Refused in the same cases as `steal`. */
export const selectSteal = (state: PlayingGame, tap: ThiefPosition): PlayingGame => {
  const turn = turnToSteal(state, tap);
  const { playerId, position } = tap;

  return withTurn(state, { ...turn, thief: { playerId, selecting: true, selection: position } });
};

/** Nobody else can steal now, so the window only stays to show the Confirmed selection on the TV. */
const toConfirmedSteal = (
  state: PlayingGame,
  turn: StealingTurn,
  { playerId, position, nowMs }: ThiefPosition,
): PlayingGame =>
  withTurn(state, {
    ...turn,
    steals: [...turn.steals, { playerId, position }],
    thief: { playerId, selecting: false, selection: null },
    stealWindow: startDeadline(stealShownMs(), nowMs),
  });

/** The Confirmed selection of the Thief. */
export const steal = (state: PlayingGame, playerId: string, position: number, nowMs: number): PlayingGame => {
  const chosen = { playerId, position, nowMs };

  return toConfirmedSteal(state, turnToSteal(state, chosen), chosen);
};

/** The Selection of a Thief at the table becomes the Confirmed selection. With no Selection the window runs again. */
export const thiefTimeout = (state: PlayingGame, nowMs: number): PlayingGame => {
  const turn = stealingTurnOf(state.table);
  const { thief } = turn;

  if (!thief) {
    return refuse('not-thief');
  }

  const { playerId, selection } = thief;

  return selection !== null && findPlayer(state, playerId)
    ? toConfirmedSteal(state, turn, { playerId, position: selection, nowMs })
    : resumeWindow(state, turn, nowMs);
};

export const finishSteal = (state: PlayingGame, nowMs: number): PlayingGame => {
  const { paused, turn } = state.table;

  return !paused && turn.step === 'stealing' && isOver(turn.stealWindow, nowMs) ? reveal(state) : state;
};

/** Refused while a thief selects: the thief has paid and the thiefSelection clock decides. */
export const endSteal = (state: PlayingGame): PlayingGame => {
  const { thief } = stealingTurnOf(unpausedTableOf(state));

  return thief?.selecting ? refuse('not-stealing') : reveal(state);
};
