// "Cofnij ruch": a stack of snapshots, one per move the host can take back. Pure rules like the rest of `game/`.
// Idea from Needledrop (MIT): undo as a stack of state snapshots.
import { UNDO_LIMIT, type UndoMove, type UndoView } from '../../shared/game';
import { refuse } from './gameStore';
import type { GameState, UndoEntry } from './state';

/**
 * Notes a move so the host can undo it. Call it with the state before the move and the state the move made.
 * @param before - The game before the move.
 * @param move - Which move it was.
 * @param playerId - Who made it (the name is shown in the question), or null.
 * @param after - The game after the move.
 * @returns `after` with the step on the stack; `before` itself when the move changed nothing.
 */
export const recordUndo = (before: GameState, move: UndoMove, playerId: string | null, after: GameState): GameState => {
  if (after === before) return before;
  const deckBefore = before.table?.deck ?? [];
  const deckAfter = after.table?.deck ?? [];
  const entry: UndoEntry = {
    move,
    player: before.players.find(({ id }) => id === playerId)?.name ?? null,
    snapshot: {
      phase: before.phase,
      players: before.players,
      table: before.table && { ...before.table, deck: [] },
      result: before.result,
    },
    // Moves only take cards from the top of the deck
    drawn: deckBefore.slice(0, Math.max(0, deckBefore.length - deckAfter.length)),
  };
  return { ...after, undo: [...before.undo, entry].slice(-UNDO_LIMIT) };
};

/**
 * What the next undo would take back.
 * @param state - Current game.
 * @returns the move and the player, or null when the stack is empty.
 */
export const nextUndo = ({ undo }: GameState): UndoView | null => {
  const last = undo.at(-1);
  return last ? { move: last.move, player: last.player } : null;
};

/**
 * Takes back the last move. The seats, the removed players and the host's pause stay as they are now. A steal
 * window that comes back gets its full length again, so it cannot be over already. The last trade notice stays, so
 * the TV does not show it twice.
 * @param state - Current game.
 * @param nowMs - The time now (ms since 1970).
 * @returns the game as it was before the move.
 * @throws HttpError 400 `paused` and `nothing-to-undo`.
 */
export const undoLast = (state: GameState, nowMs: number): GameState => {
  const entry = state.undo.at(-1);
  if (!entry) return refuse('nothing-to-undo');
  // The speaker is paused: a new song would start only at "Wznów", and the old one would resume instead
  if (state.table?.paused) return refuse('paused');
  const { snapshot } = entry;
  const table = snapshot.table && {
    ...snapshot.table,
    deck: [...entry.drawn, ...(state.table?.deck ?? [])],
    paused: false,
    lastTrade: state.table?.lastTrade ?? null,
    turn:
      snapshot.table.turn.step === 'stealing'
        ? { ...snapshot.table.turn, stealEndsAt: nowMs + snapshot.table.turn.stealMs, stealRemaining: null }
        : snapshot.table.turn,
  };
  return {
    ...state,
    phase: snapshot.phase,
    players: snapshot.players,
    table,
    result: snapshot.result,
    undo: state.undo.slice(0, -1),
  };
};
