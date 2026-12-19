import { STEAL_COST } from '../../shared/game';
import { refuse } from './refusal';
import { clockSettingMs } from './settings';
import type { GameState, Player } from './state';
import { reveal, tableOf, withTurn } from './turn';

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
    stealEndsAt: nowMs + durationMs,
    stealRemaining: null,
    stealMs: durationMs,
    thief: null,
  });
};

const checkWindow = (state: GameState, playerId: string, nowMs: number): Player => {
  const table = tableOf(state);
  const { turn } = table;

  if (table.paused) {
    return refuse('paused');
  }

  if (turn.step !== 'stealing') {
    return refuse('not-stealing');
  }

  if (turn.stealEndsAt !== null && nowMs >= turn.stealEndsAt) {
    return refuse('not-stealing');
  }

  if (turn.playerId === playerId) {
    return refuse('own-turn');
  }

  return state.players.find(({ id }) => id === playerId) ?? refuse('no-player');
};

/** The token is paid here. Works for any player id, so the host can steal for a Phoneless player. */
export const claimSteal = (state: GameState, playerId: string, nowMs: number): GameState => {
  const me = checkWindow(state, playerId, nowMs);
  const { turn } = tableOf(state);

  if (turn.passed.includes(playerId)) {
    return refuse('already-passed');
  }

  if (turn.thief) {
    return refuse('steal-taken');
  }

  if (me.tokens < STEAL_COST) {
    return refuse('no-tokens');
  }

  const paid: GameState = {
    ...state,
    players: state.players.map((player) =>
      player.id === playerId ? { ...player, tokens: player.tokens - STEAL_COST } : player,
    ),
  };

  return withTurn(paid, {
    thief: { playerId, selecting: true },
    stealRemaining: Math.max(0, (turn.stealEndsAt ?? nowMs) - nowMs),
    stealEndsAt: null,
  });
};

export const passSteal = (state: GameState, playerId: string, nowMs: number): GameState => {
  const me = checkWindow(state, playerId, nowMs);
  const { turn } = tableOf(state);

  if (turn.thief?.playerId === playerId) {
    return refuse('already-stole');
  }

  if (turn.passed.includes(playerId)) {
    return refuse('already-passed');
  }

  if (me.tokens < STEAL_COST) {
    return refuse('no-tokens');
  }

  return withTurn(state, { passed: [...turn.passed, playerId] });
};

/** Whether the window may end early: nobody can steal any more. False while a thief selects and while any other player is a Phoneless player. */
export const allPassed = (state: GameState): boolean => {
  const table = state.table;

  if (!table || table.turn.step !== 'stealing' || table.turn.thief?.selecting) {
    return false;
  }

  const { turn } = table;
  const others = state.players.filter(({ id }) => id !== turn.playerId);

  return (
    others.every(({ phone }) => phone) &&
    (!!turn.thief || others.every((player) => !canSteal(player, turn.playerId) || turn.passed.includes(player.id)))
  );
};

/** Call it after a move that can leave the last player unable to act: a pass, the end of a Thief's Selection. */
export const endIfAllPassed = (state: GameState): GameState => (allPassed(state) ? endSteal(state) : state);

const resumeWindow = (state: GameState, nowMs: number): GameState =>
  withTurn(state, {
    thief: { ...(tableOf(state).turn.thief ?? { playerId: '' }), selecting: false },
    stealEndsAt: nowMs + (tableOf(state).turn.stealRemaining ?? 0),
    stealRemaining: null,
  });

export const steal = (state: GameState, playerId: string, position: number, nowMs: number): GameState => {
  const table = tableOf(state);
  const { turn } = table;

  if (table.paused) {
    return refuse('paused');
  }

  if (turn.step !== 'stealing') {
    return refuse('not-stealing');
  }

  if (turn.thief?.playerId !== playerId) {
    return refuse('not-thief');
  }

  if (!turn.thief.selecting) {
    return refuse(turn.steals.some((confirmed) => confirmed.playerId === playerId) ? 'already-stole' : 'time-over');
  }

  if (turn.clock?.endsAt != null && nowMs >= turn.clock.endsAt) {
    return refuse('time-over');
  }

  const length = state.players.find(({ id }) => id === turn.playerId)?.timeline.length ?? 0;

  if (!Number.isInteger(position) || position < 0 || position > length) {
    return refuse('bad-position');
  }

  if (position === turn.position) {
    return refuse('position-taken');
  }

  return endIfAllPassed(resumeWindow(withTurn(state, { steals: [...turn.steals, { playerId, position }] }), nowMs));
};

export const thiefTimeout = (state: GameState, nowMs: number): GameState => endIfAllPassed(resumeWindow(state, nowMs));

export const finishSteal = (state: GameState, nowMs: number): GameState => {
  const table = state.table;

  if (!table || table.paused || table.turn.step !== 'stealing') {
    return state;
  }

  return (table.turn.stealEndsAt ?? Infinity) <= nowMs ? reveal(state) : state;
};

/** Refused while a thief selects: the thief has paid and the thiefSelection clock decides. */
export const endSteal = (state: GameState): GameState => {
  const table = tableOf(state);

  if (table.paused) {
    return refuse('paused');
  }

  if (table.turn.step !== 'stealing' || table.turn.thief?.selecting) {
    return refuse('not-stealing');
  }

  return reveal(state);
};
