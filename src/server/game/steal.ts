import { STEAL_COST } from '../../shared/game';
import { freezeDeadline, isOver, resumeDeadline, startDeadline } from './deadline';
import { activePlayer, addTokens, changePlayer, findPlayer } from './players';
import { refuse } from './refusal';
import { clockSettingMs } from './settings';
import { checkSpend } from './spendRules';
import type { PlayingGame, Player, StealingTurn } from './state';
import { checkStealWindow } from './stealWindow';
import { placingTurnOf, stealingTurnOf, unpausedTableOf, withTurn } from './table';
import { isPosition } from './timeline';
import { forNextStep, reveal } from './turn';

const canSteal = (player: Player, activeId: string): boolean => player.id !== activeId && player.tokens >= STEAL_COST;

/** Runs after the Answer. Reveals at once when nobody can steal. A Steal window length of 0 or less means no window. */
export const startSteal = (state: PlayingGame, nowMs: number): PlayingGame => {
  const turn = placingTurnOf(state.table);
  const { position, ask, answer } = turn;
  const durationMs = clockSettingMs(state, 'steal');

  if (durationMs <= 0 || !state.players.some((player) => canSteal(player, turn.playerId))) {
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
    thief: { playerId, selecting: true },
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

/** Whether the window may end early: nobody can steal any more. False while a thief selects and while any other player is a Phoneless player. */
export const allPassed = (state: PlayingGame): boolean => {
  const { turn } = state.table;

  if (turn.step !== 'stealing' || turn.thief?.selecting) {
    return false;
  }

  const others = state.players.filter(({ id }) => id !== turn.playerId);

  return (
    others.every(({ phone }) => phone) &&
    (!!turn.thief || others.every((player) => !canSteal(player, turn.playerId) || turn.passed.includes(player.id)))
  );
};

/** Call it after a move that can leave the last player unable to act: a pass, the end of a Thief's Selection. */
export const endIfAllPassed = (state: PlayingGame): PlayingGame => (allPassed(state) ? endSteal(state) : state);

const resumeWindow = (state: PlayingGame, turn: StealingTurn, nowMs: number): PlayingGame =>
  endIfAllPassed(withTurn(state, { ...turn, stealWindow: resumeDeadline(turn.stealWindow, nowMs) }));

export const steal = (state: PlayingGame, playerId: string, position: number, nowMs: number): PlayingGame => {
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

  if (!isPosition(activePlayer(state).timeline, position)) {
    return refuse('bad-position');
  }

  if (position === turn.position) {
    return refuse('position-taken');
  }

  const steals = [...turn.steals, { playerId, position }];

  return resumeWindow(state, { ...turn, steals, thief: { playerId, selecting: false } }, nowMs);
};

export const thiefTimeout = (state: PlayingGame, nowMs: number): PlayingGame => {
  const turn = stealingTurnOf(state.table);

  return turn.thief
    ? resumeWindow(state, { ...turn, thief: { ...turn.thief, selecting: false } }, nowMs)
    : refuse('not-thief');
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
