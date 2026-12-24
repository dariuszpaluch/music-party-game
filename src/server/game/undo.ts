// Idea from Needledrop (MIT): undo as a stack of state snapshots.
import { UNDO_LIMIT, type Move, type UndoView } from '../../shared/game';
import { startDeadline } from './deadline';
import { findPlayer } from './players';
import { refuse } from './refusal';
import type { GameState, Turn, UndoEntry } from './state';

/** Returns `before` itself when the move changed nothing. */
export const recordUndo = (before: GameState, move: Move, playerId: string | null, after: GameState): GameState => {
  if (after === before) {
    return before;
  }

  const deckBefore = before.table?.deck ?? [];
  const deckAfter = after.table?.deck ?? [];
  const entry: UndoEntry = {
    move,
    player: playerId === null ? null : (findPlayer(before, playerId)?.name ?? null),
    snapshot: {
      phase: before.phase,
      players: before.players,
      table: before.table && { ...before.table, deck: [], upcoming: [] },
      result: before.result,
    },
    drawn: deckBefore.slice(0, Math.max(0, deckBefore.length - deckAfter.length)),
  };

  return { ...after, undo: [...before.undo, entry].slice(-UNDO_LIMIT) };
};

export const nextUndo = ({ undo }: GameState): UndoView | null => {
  const last = undo.at(-1);

  return last ? { move: last.move, player: last.player, depth: undo.length } : null;
};

/** Adds cards that a later effect took from the top of the deck to the last step, so its undo puts them back. */
export const keepDrawn = (before: GameState, after: GameState): GameState => {
  const taken = (before.table?.deck.length ?? 0) - (after.table?.deck.length ?? 0);
  const last = after.undo.at(-1);

  if (taken <= 0 || !last) {
    return after;
  }

  return {
    ...after,
    undo: [...after.undo.slice(0, -1), { ...last, drawn: [...last.drawn, ...before.table!.deck.slice(0, taken)] }],
  };
};

const musicResultNow = (restored: Turn, now: Turn | undefined): Partial<Pick<Turn, 'problem' | 'durationMs'>> =>
  now?.card.spotifyId === restored.card.spotifyId ? { problem: now.problem, durationMs: now.durationMs } : {};

/** Refused (`stale-undo`) unless `expected` names the move and the depth of the last step. */
export const undoLast = (state: GameState, nowMs: number, expected?: Pick<UndoView, 'move' | 'depth'>): GameState => {
  const entry = state.undo.at(-1);

  if (!entry) {
    return refuse('nothing-to-undo');
  }

  if (expected && (expected.move !== entry.move || expected.depth !== state.undo.length)) {
    return refuse('stale-undo');
  }

  if (state.table?.paused) {
    return refuse('paused');
  }

  const { snapshot } = entry;
  const table = snapshot.table && {
    ...snapshot.table,
    deck: [...entry.drawn, ...(state.table?.deck ?? [])],
    upcoming: state.table?.upcoming ?? [],
    paused: false,
    turn: {
      ...snapshot.table.turn,
      clock: null,
      ...musicResultNow(snapshot.table.turn, state.table?.turn),
      ...(snapshot.table.turn.step === 'stealing' &&
      snapshot.table.turn.stealWindow &&
      !snapshot.table.turn.thief?.selecting
        ? { stealWindow: startDeadline(snapshot.table.turn.stealWindow.ms, nowMs) }
        : {}),
    },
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
