import { MAX_TOKENS, STEAL_COST } from '../../shared/game';
import { freezeDeadline, resumeDeadline } from './deadline';
import { refuse } from './refusal';
import type { GameState, Table } from './state';
import { endedTurn, skipUnavailable, startNextTurn, tableOf } from './turn';

/** Freezes the steal window and the turn clock (the time left is kept); resume sets new deadlines. */
export const setPaused = (state: GameState, paused: boolean, nowMs: number = Date.now()): GameState => {
  const table = tableOf(state);

  if (table.paused === paused) {
    return state;
  }

  const { turn } = table;
  const pause = paused ? freezeDeadline : resumeDeadline;
  const clock = turn.clock && pause(turn.clock, nowMs);
  const thiefSelects = turn.thief?.selecting === true;
  const stealWindow =
    turn.step === 'stealing' && turn.stealWindow && !thiefSelects ? pause(turn.stealWindow, nowMs) : turn.stealWindow;

  return { ...state, table: { ...table, paused, turn: { ...turn, clock, stealWindow } } };
};

/** "Powtórz turę": the next card, free. The old song stays switched on. Refused unless the turn is in the placing step and the game runs. */
export const repeatTurn = (state: GameState): GameState => {
  const table = tableOf(state);

  if (table.paused) {
    return refuse('paused');
  }

  if (table.turn.step !== 'placing') {
    return refuse('not-placing');
  }

  if (!table.deck.length) {
    return refuse('deck-empty');
  }

  return skipUnavailable(state, table.turn.card.spotifyId);
};

/** The same swap as `repeatTurn`. The caller must also add the song to the switched-off songs (`songs/`). */
export const omitSong = repeatTurn;

export const requirePhoneless = (state: GameState, playerId: string): void => {
  const player = state.players.find(({ id }) => id === playerId) ?? refuse('no-player');

  if (player.phone) {
    refuse('has-phone');
  }
};

/**
 * Their cards are dropped and the player goes to `removed`. Undo steps are cleared. When nobody is left to play, the turn
 * stays revealed with outcome `ended` until the host adds a player. The tie-break ends with its last tied leader. A
 * removed Phone host clears the choice of the Phone host.
 */
export const removePlayer = (state: GameState, playerId: string): GameState => {
  const left = moveToRemoved(state, playerId);
  const { settings } = left;

  return {
    ...left,
    settings: settings.phoneHost === playerId ? { ...settings, phoneHost: null } : settings,
    undo: [],
  };
};

const moveToRemoved = (state: GameState, playerId: string): GameState => {
  const player = state.players.find(({ id }) => id === playerId) ?? refuse('no-player');

  if (state.phase === 'ended') {
    return refuse('not-playing');
  }

  const { table: current } = state;
  const refunded =
    current?.turn.playerId === playerId && current.turn.step === 'stealing'
      ? [
          ...current.turn.steals.map(({ playerId }) => playerId),
          ...(current.turn.thief?.selecting ? [current.turn.thief.playerId] : []),
        ]
      : [];
  const left: GameState = {
    ...state,
    players: state.players
      .filter(({ id }) => id !== playerId)
      .map((other) =>
        refunded.includes(other.id) ? { ...other, tokens: Math.min(MAX_TOKENS, other.tokens + STEAL_COST) } : other,
      ),
    removed: [...state.removed, { id: player.id, playerKey: player.playerKey }],
  };
  const { table } = state;

  if (!table) {
    return left;
  }

  const index = table.order.indexOf(playerId);
  const { turn } = table;
  const tiedLeft = table.tieBreak?.filter((id) => id !== playerId);
  const base = {
    ...table,
    order: table.order.filter((id) => id !== playerId),
    turnSkip: table.turnSkip.filter((id) => id !== playerId),
    tieBreak: tiedLeft?.length ? tiedLeft : null,
    droppedCards: [...table.droppedCards, ...player.timeline],
  };

  if (turn.playerId !== playerId) {
    const turnIndex = index !== -1 && index < table.turnIndex ? table.turnIndex - 1 : table.turnIndex;

    return { ...left, table: { ...base, turnIndex } };
  }

  const cardInPlay = turn.step === 'placing' || turn.step === 'stealing';
  const ended: Table = {
    ...base,
    paused: false,
    droppedCards: cardInPlay ? [...base.droppedCards, turn.card] : base.droppedCards,
    turn: endedTurn(turn, 'ended'),
  };

  const isNobodyLeft = !ended.order.length && !ended.turnSkip.length;

  if (isNobodyLeft) {
    return { ...left, table: ended };
  }

  return startNextTurn(left, ended, index);
};
