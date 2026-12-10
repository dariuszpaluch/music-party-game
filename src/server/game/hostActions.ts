// What the host does on the host screen besides "Next": pause, end a turn, play for a player and remove a player.
// Each is one pure action, so the undo ticket can keep snapshots. Music goes through `turnEffects.ts`.
import { MAX_TOKENS, STEAL_COST } from '../../shared/game';
import type { Answer } from './answer';
import { endGame } from './ending';
import { refuse } from './gameStore';
import type { GameState, Turn } from './state';
import { drawCard, lockIn, moveTo, newTurn, nextTable, tieShare, reveal, skipUnavailable, tableOf } from './turn';

/**
 * Pauses or resumes the game. While paused no phone can act and "Next" is refused. A running steal window freezes:
 * the time left is kept, and resume sets a new deadline.
 * @param state - Game with a table.
 * @param paused - The new value; setting the same value again changes nothing.
 * @param nowMs - The time of the change (ms since 1970).
 * @returns the new state.
 */
export const setPaused = (state: GameState, paused: boolean, nowMs: number = Date.now()): GameState => {
  const table = tableOf(state);
  if (table.paused === paused) return state;
  const { turn } = table;
  if (turn.step !== 'stealing') return { ...state, table: { ...table, paused } };
  const timing = paused
    ? { stealRemaining: Math.max(0, (turn.stealEndsAt ?? nowMs) - nowMs), stealEndsAt: null }
    : { stealRemaining: null, stealEndsAt: nowMs + (turn.stealRemaining ?? 0) };
  return { ...state, table: { ...table, paused, turn: { ...turn, ...timing } } };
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
 * "Powtórz turę": the active player gets the next card, free, like the swap of an unplayable song. The old song stays
 * enabled (it goes to the discard pile). Only while the player guesses and the game runs: after the lock-in the player
 * has answered, and a paused speaker would start the new song only at "Wznów".
 * @param state - Game while the active player guesses.
 * @returns the state with a new turn of the same player.
 * @throws HttpError 400 `paused`, `not-guessing` or `deck-empty`.
 */
export const repeatTurn = (state: GameState): GameState => {
  const table = tableOf(state);
  if (table.paused) return refuse('paused');
  if (table.turn.step !== 'guessing') return refuse('not-guessing');
  if (!table.deck.length) return refuse('deck-empty');
  return skipUnavailable(state, table.turn.card.trackId);
};

/**
 * The host disables the song of the turn for good (wrong year, does not play): the same swap as `repeatTurn`.
 * The disabled list itself lives outside the game (see `songs/`).
 */
export const disableSong = repeatTurn;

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
 * works again after the host adds a player. An empty deck, or a new round with someone at the target, ends the game.
 * @param state - Current game.
 * @param playerId - Who goes.
 * @returns the new state.
 * Undo steps are cleared: a snapshot would bring the player back.
 * @throws HttpError 400 `no-player` for an unknown id, `not-playing` after the game has ended.
 */
export const removePlayer = (state: GameState, playerId: string): GameState => ({
  ...removeSeat(state, playerId),
  undo: [],
});

/** The rules of `removePlayer`, before the undo stack is cleared. */
const removeSeat = (state: GameState, playerId: string): GameState => {
  const player = state.players.find(({ id }) => id === playerId) ?? refuse('no-player');
  if (state.phase === 'ended') return refuse('not-playing');
  // The turn ends without a reveal when the active player goes: the tokens of the steals come back.
  // Only while the window is open - after the reveal the challengers have paid for good.
  const { table: current } = state;
  const refunded =
    current?.turn.playerId === playerId && current.turn.step === 'stealing'
      ? current.turn.steals.map((pick) => pick.playerId)
      : [];
  const left: GameState = {
    ...state,
    players: state.players
      .filter(({ id }) => id !== playerId)
      .map((other) =>
        refunded.includes(other.id) ? { ...other, tokens: Math.min(MAX_TOKENS, other.tokens + STEAL_COST) } : other,
      ),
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
    tieBreak: table.tieBreak?.filter((id) => id !== playerId) ?? null,
    discard: [...table.discard, ...player.timeline],
  };
  if (turn.playerId !== playerId) {
    // A player before the pointer leaves: the pointer moves back with the list
    const turnIndex = index !== -1 && index < table.turnIndex ? table.turnIndex - 1 : table.turnIndex;
    return { ...left, table: { ...base, turnIndex } };
  }
  // A card that is still guessed is not on a timeline or in the discard pile yet
  const open = turn.step === 'guessing' || turn.step === 'stealing';
  const discarded = open ? { ...base, discard: [...base.discard, turn.card] } : base;
  const moved = moveTo({ ...discarded, paused: false }, index);
  const playerAfter = moved.order[moved.turnIndex];
  if (!playerAfter) {
    const ended: Turn = { ...turn, step: 'revealed', gap: null, answer: null, outcome: 'ended' };
    return { ...left, table: { ...discarded, paused: false, turn: ended } };
  }
  const drawn = drawCard(moved.deck);
  // Same end rule as "Next" (target, tie-break, empty deck)
  const after = drawn && nextTable(left, { ...discarded, paused: false }, index);
  if (!drawn || !after) {
    const over: Turn = { ...turn, step: 'revealed', gap: null, answer: null, outcome: 'ended' };
    return endGame(
      { ...left, table: { ...discarded, paused: false, turn: over } },
      drawn ? undefined : tieShare(discarded, index),
    );
  }
  return { ...left, table: { ...after, deck: drawn.deck, turn: newTurn(after.order[after.turnIndex], drawn.card) } };
};
