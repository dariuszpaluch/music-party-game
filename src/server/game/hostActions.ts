import { MAX_TOKENS, STEAL_COST } from '../../shared/game';
import { pauseClock } from './clock';
import { finishGame } from './ending';
import { refuse } from './gameStore';
import type { GameState, Turn } from './state';
import { drawCard, moveTo, newTurn, nextTable, tieShare, skipUnavailable, tableOf } from './turn';

/** Freezes the steal window and the turn clock (the time left is kept); resume sets new deadlines. */
export const setPaused = (state: GameState, paused: boolean, nowMs: number = Date.now()): GameState => {
  const table = tableOf(state);

  if (table.paused === paused) {
    return state;
  }

  const { turn } = table;
  const clock = turn.clock && pauseClock(turn.clock, paused, nowMs);
  const timing = stealTiming(turn, paused, nowMs);

  return { ...state, table: { ...table, paused, turn: { ...turn, ...timing, clock } } };
};

const stealTiming = (turn: Turn, paused: boolean, nowMs: number) => {
  if (turn.step !== 'stealing' || turn.thief?.selecting) {
    return {};
  }

  if (paused) {
    return { stealRemaining: Math.max(0, (turn.stealEndsAt ?? nowMs) - nowMs), stealEndsAt: null };
  }

  return { stealRemaining: null, stealEndsAt: nowMs + (turn.stealRemaining ?? 0) };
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
 * stays revealed with outcome `ended` until the host adds a player.
 */
export const removePlayer = (state: GameState, playerId: string): GameState => ({
  ...moveToRemoved(state, playerId),
  undo: [],
});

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
  const base = {
    ...table,
    order: table.order.filter((id) => id !== playerId),
    turnSkip: table.turnSkip.filter((id) => id !== playerId),
    tieBreak: table.tieBreak?.filter((id) => id !== playerId) ?? null,
    droppedCards: [...table.droppedCards, ...player.timeline],
  };

  if (turn.playerId !== playerId) {
    const turnIndex = index !== -1 && index < table.turnIndex ? table.turnIndex - 1 : table.turnIndex;

    return { ...left, table: { ...base, turnIndex } };
  }

  const cardInPlay = turn.step === 'placing' || turn.step === 'stealing';
  const withDropped = cardInPlay ? { ...base, droppedCards: [...base.droppedCards, turn.card] } : base;
  const moved = moveTo({ ...withDropped, paused: false }, index);
  const playerAfter = moved.order[moved.turnIndex];

  if (!playerAfter) {
    const ended: Turn = {
      ...turn,
      step: 'revealed',
      position: null,
      answer: null,
      outcome: 'ended',
      ask: null,
      autoAdvanceStopped: true,
      clock: null,
    };

    return { ...left, table: { ...withDropped, paused: false, turn: ended } };
  }

  const drawn = drawCard(moved.deck);
  const after = drawn && nextTable(left, { ...withDropped, paused: false }, index);

  if (!drawn || !after) {
    const over: Turn = {
      ...turn,
      step: 'revealed',
      position: null,
      answer: null,
      outcome: 'ended',
      ask: null,
      clock: null,
    };

    return finishGame(
      { ...left, table: { ...withDropped, paused: false, turn: over } },
      drawn ? undefined : tieShare(withDropped, index),
    );
  }

  return { ...left, table: { ...after, deck: drawn.deck, turn: newTurn(after.order[after.turnIndex], drawn.card) } };
};
