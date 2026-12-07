// What the host does on the host screen besides "Next": pause, end a turn, play for a player and remove a player.
// Each is one pure action, so the undo ticket can keep snapshots. Music goes through `turnEffects.ts`.
import { refuse } from './gameStore';
import type { Answer } from './answer';
import type { GameState, Turn } from './state';
import { drawCard, lockIn, moveTo, newTurn, reveal, tableOf } from './turn';

/**
 * Pauses or resumes the game. While paused no phone can act and "Next" is refused.
 * @param state - Game with a table.
 * @param paused - The new value; setting the same value again changes nothing.
 * @returns the new state.
 */
export const setPaused = (state: GameState, paused: boolean): GameState => {
  const table = tableOf(state);
  return table.paused === paused ? state : { ...state, table: { ...table, paused } };
};

/**
 * The host ends the turn of a slow player before the lock-in: the card is discarded, the turn goes to the reveal with
 * outcome `ended` (the TV shows the song), nobody gets a token.
 * @param state - Game while the active player guesses.
 * @returns the new state.
 */
export const endTurn = (state: GameState): GameState => {
  const table = tableOf(state);
  const { turn } = table;
  if (table.paused) return refuse('paused');
  if (turn.step !== 'guessing') return refuse('not-guessing');
  return {
    ...state,
    table: {
      ...table,
      discard: [...table.discard, turn.card],
      turn: { ...turn, step: 'revealed', gap: null, answer: null, outcome: 'ended' },
    },
  };
};

/**
 * The host plays the turn for the active player (no phone, or a phone that does not answer): the same lock-in and
 * reveal as the phone's, with the same answer check.
 * @param state - Game while the active player guesses.
 * @param gap - The gap the host picked.
 * @param typed - Title and artist the host typed.
 * @returns the revealed state.
 */
export const playFor = (state: GameState, gap: number, typed?: Answer): GameState =>
  reveal(lockIn(state, tableOf(state).turn.playerId, gap, typed));

/**
 * Takes a player out of the game (lobby or running). Their cards are discarded and their seat is remembered so the
 * phone can say it was removed. In a running game they leave the order too. When the active player goes, the current
 * card is discarded and the next player's turn starts at once with a new card (this also ends a pause: a new song
 * starts). When nobody is left to play, the turn stays revealed with outcome `ended` and the order is empty; "Next"
 * works again after the host adds a player.
 * @param state - Current game.
 * @param playerId - Who goes.
 * @returns the new state.
 * @throws HttpError 400 `no-player` for an unknown id, `deck-empty` when the next turn has no card to draw.
 */
export const removePlayer = (state: GameState, playerId: string): GameState => {
  const player = state.players.find(({ id }) => id === playerId) ?? refuse('no-player');
  const left: GameState = {
    ...state,
    players: state.players.filter(({ id }) => id !== playerId),
    removed: [...state.removed, { id: player.id, token: player.token }],
  };
  const { table } = state;
  if (!table) return left;
  const index = table.order.indexOf(playerId);
  const { turn } = table;
  const base = {
    ...table,
    order: table.order.filter((id) => id !== playerId),
    pending: table.pending.filter((id) => id !== playerId),
    discard: [...table.discard, ...player.timeline],
  };
  if (turn.playerId !== playerId) {
    // A player before the pointer leaves: the pointer moves back with the list
    const turnIndex = index !== -1 && index < table.turnIndex ? table.turnIndex - 1 : table.turnIndex;
    return { ...left, table: { ...base, turnIndex } };
  }
  // A card that is still guessed is not on a timeline or in the discard pile yet
  const discarded = turn.step === 'guessing' ? { ...base, discard: [...base.discard, turn.card] } : base;
  const moved = moveTo({ ...discarded, paused: false }, index);
  const playerAfter = moved.order[moved.turnIndex];
  if (!playerAfter) {
    const ended: Turn = { ...turn, step: 'revealed', gap: null, answer: null, outcome: 'ended' };
    return { ...left, table: { ...discarded, paused: false, turn: ended } };
  }
  const drawn = drawCard(moved.deck) ?? refuse('deck-empty');
  return { ...left, table: { ...moved, deck: drawn.deck, turn: newTurn(playerAfter, drawn.card) } };
};
