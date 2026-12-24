import { STEAL_COST } from '../../shared/game';
import { positionsOf } from '../../shared/positions';
import { freezeDeadline, isOver, resumeDeadline, startDeadline } from './deadline';
import { activePlayer, addTokens, changePlayer, findPlayer } from './players';
import { refuse } from './refusal';
import { clockSettingMs } from './settings';
import { checkSpend } from './spendRules';
import type { GameState, Player } from './state';
import { checkStealWindow } from './stealWindow';
import { tableOf, unpausedTableOf, withTurn } from './table';
import { reveal } from './turn';

const canSteal = (player: Player, activeId: string): boolean => player.id !== activeId && player.tokens >= STEAL_COST;

/** Reveals at once when nobody can steal. A Steal window length of 0 or less means no window. */
export const startSteal = (state: GameState, nowMs: number): GameState => {
  const { turn } = tableOf(state);
  const durationMs = clockSettingMs(state, 'steal');

  if (durationMs <= 0 || !state.players.some((player) => canSteal(player, turn.playerId))) {
    return reveal(state);
  }

  return withTurn(state, {
    step: 'stealing',
    stealWindow: startDeadline(durationMs, nowMs),
    thief: null,
  });
};

/** The token is paid here. Works for any player id, so the host can steal for a Phoneless player. */
export const claimSteal = (state: GameState, playerId: string, nowMs: number): GameState => {
  checkSpend(state, { spend: 'steal', playerId, nowMs });
  const { turn } = tableOf(state);

  const paid = changePlayer(state, playerId, (player) => addTokens(player, -STEAL_COST));

  return withTurn(paid, {
    thief: { playerId, selecting: true, selection: null },
    stealWindow: turn.stealWindow && freezeDeadline(turn.stealWindow, nowMs),
  });
};

export const passSteal = (state: GameState, playerId: string, nowMs: number): GameState => {
  const { turn } = unpausedTableOf(state);
  const checked = checkStealWindow(turn, findPlayer(state, playerId), nowMs);

  if (!checked.ok) {
    return refuse(checked.error);
  }

  if (turn.thief?.playerId === playerId) {
    return refuse('already-stole');
  }

  if (turn.passed.includes(playerId)) {
    return refuse('already-passed');
  }

  if (checked.player.tokens < STEAL_COST) {
    return refuse('no-tokens');
  }

  return withTurn(state, { passed: [...turn.passed, playerId] });
};

/**
 * Whether the window ends early: nobody can steal any more. False while a Thief at the table selects, and in a paused
 * game. After a Thief, true only when every other player has a phone.
 */
export const allPassed = (state: GameState): boolean => {
  const { table } = state;

  if (!table || table.paused || table.turn.step !== 'stealing') {
    return false;
  }

  const { turn } = table;
  const others = state.players.filter(({ id }) => id !== turn.playerId);

  if (!turn.thief) {
    return others.every((player) => !canSteal(player, turn.playerId) || turn.passed.includes(player.id));
  }

  const isThiefSelecting = turn.thief.selecting && !!findPlayer(state, turn.thief.playerId);

  return !isThiefSelecting && others.every(({ phone }) => phone);
};

/**
 * Call it after a change that can leave nobody who can steal: a pass, a Trade, the end of a Thief's Selection, a
 * removal, a resume.
 */
export const endIfAllPassed = (state: GameState): GameState => (allPassed(state) ? reveal(state) : state);

const resumeWindow = (state: GameState, nowMs: number): GameState => {
  const { thief, stealWindow } = tableOf(state).turn;

  return withTurn(state, {
    thief: { playerId: thief?.playerId ?? '', selecting: false, selection: null },
    stealWindow: stealWindow && resumeDeadline(stealWindow, nowMs),
  });
};

const checkThiefPosition = (state: GameState, playerId: string, position: number, nowMs: number): void => {
  const { turn } = unpausedTableOf(state);

  if (turn.step !== 'stealing') {
    refuse('not-stealing');
  }

  if (turn.thief?.playerId !== playerId) {
    refuse('not-thief');
  }

  if (!turn.thief?.selecting) {
    refuse(turn.steals.some((confirmed) => confirmed.playerId === playerId) ? 'already-stole' : 'time-over');
  }

  if (turn.clock && isOver(turn.clock, nowMs)) {
    refuse('time-over');
  }

  if (!positionsOf(activePlayer(state)?.timeline ?? []).includes(position)) {
    refuse('bad-position');
  }

  if (position === turn.position) {
    refuse('position-taken');
  }
};

/** A tap of the Thief: only a Selection, so it never counts as a Steal. Refused in the same cases as `steal`. */
export const selectSteal = (state: GameState, playerId: string, position: number, nowMs: number): GameState => {
  checkThiefPosition(state, playerId, position, nowMs);

  return withTurn(state, { thief: { playerId, selecting: true, selection: position } });
};

/** The Confirmed selection of the Thief. */
export const steal = (state: GameState, playerId: string, position: number, nowMs: number): GameState => {
  checkThiefPosition(state, playerId, position, nowMs);
  const { turn } = tableOf(state);

  return endIfAllPassed(resumeWindow(withTurn(state, { steals: [...turn.steals, { playerId, position }] }), nowMs));
};

export const thiefTimeout = (state: GameState, nowMs: number): GameState => endIfAllPassed(resumeWindow(state, nowMs));

export const finishSteal = (state: GameState, nowMs: number): GameState => {
  const table = state.table;

  if (!table || table.paused || table.turn.step !== 'stealing') {
    return state;
  }

  const { stealWindow } = table.turn;

  return stealWindow && isOver(stealWindow, nowMs) ? reveal(state) : state;
};

/** Refused while a thief selects: the thief has paid and the thiefSelection clock decides. */
export const endSteal = (state: GameState): GameState => {
  const { turn } = unpausedTableOf(state);

  if (turn.step !== 'stealing' || turn.thief?.selecting) {
    return refuse('not-stealing');
  }

  return reveal(state);
};
