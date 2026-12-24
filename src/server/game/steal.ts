import { STEAL_COST } from '../../shared/game';
import { freezeDeadline, isOver, resumeDeadline, startDeadline } from './deadline';
import { addTokens, changePlayer, findPlayer } from './players';
import { refuse } from './refusal';
import { clockSettingMs } from './settings';
import { checkSpend } from './spendRules';
import type { PlayingGame, Player, StealingTurn } from './state';
import { checkStealWindow } from './stealWindow';
import { placingTurnOf, stealingTurnOf, unpausedTableOf, withTurn } from './table';
import { checkPosition, forNextStep, reveal } from './turn';

const canSteal = (player: Player, activeId: string): boolean => player.id !== activeId && player.tokens >= STEAL_COST;

/**
 * Runs after the Answer. Reveals at once when nobody can steal. A Steal window length of 0 or less means no window. In a
 * Tie-break only the tied leaders can steal: the others count as passed.
 */
export const startSteal = (state: PlayingGame, nowMs: number): PlayingGame => {
  const turn = placingTurnOf(state.table);
  const { position, ask, answer } = turn;
  const { tieBreak } = state.table;
  const passed = tieBreak ? state.players.map(({ id }) => id).filter((id) => !tieBreak.includes(id)) : [];
  const durationMs = clockSettingMs(state, 'steal');

  if (
    durationMs <= 0 ||
    !state.players.some((player) => canSteal(player, turn.playerId) && !passed.includes(player.id))
  ) {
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
    passed,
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
  const checked = checkStealWindow(unpausedTableOf(state).turn, findPlayer(state, playerId), nowMs);

  if (!checked.ok) {
    return refuse(checked.error);
  }

  const { turn, player } = checked;

  if (turn.thief?.playerId === playerId) {
    return refuse('already-stole');
  }

  if (turn.passed.includes(playerId)) {
    return refuse('already-passed');
  }

  if (player.tokens < STEAL_COST) {
    return refuse('no-tokens');
  }

  return withTurn(state, { ...turn, passed: [...turn.passed, playerId] });
};

/**
 * Whether the window ends early: nobody can steal any more. False while a Thief at the table selects, and in a paused
 * game. After a Thief, true only when every other player has a phone.
 */
export const allPassed = (state: PlayingGame): boolean => {
  const { paused, turn } = state.table;

  if (paused || turn.step !== 'stealing') {
    return false;
  }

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
export const endIfAllPassed = (state: PlayingGame): PlayingGame => (allPassed(state) ? reveal(state) : state);

/** The Selection of the Thief is over: the window runs again, or ends. */
const resumeWindow = (state: PlayingGame, turn: StealingTurn, nowMs: number): PlayingGame =>
  endIfAllPassed(
    withTurn(state, {
      ...turn,
      thief: turn.thief && { ...turn.thief, selecting: false, selection: null },
      stealWindow: resumeDeadline(turn.stealWindow, nowMs),
    }),
  );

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

/** A tap of the Thief: only a Selection, so it never counts as a Steal. Refused in the same cases as `steal`. */
export const selectSteal = (state: PlayingGame, tap: ThiefPosition): PlayingGame => {
  const turn = turnToSteal(state, tap);
  const { playerId, position } = tap;

  return withTurn(state, { ...turn, thief: { playerId, selecting: true, selection: position } });
};

/** The Confirmed selection of the Thief. */
export const steal = (state: PlayingGame, playerId: string, position: number, nowMs: number): PlayingGame => {
  const turn = turnToSteal(state, { playerId, position, nowMs });

  return resumeWindow(state, { ...turn, steals: [...turn.steals, { playerId, position }] }, nowMs);
};

export const thiefTimeout = (state: PlayingGame, nowMs: number): PlayingGame => {
  const turn = stealingTurnOf(state.table);

  return turn.thief ? resumeWindow(state, turn, nowMs) : refuse('not-thief');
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
