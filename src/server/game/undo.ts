// Idea from Needledrop (MIT): undo as a stack of state snapshots.
import { UNDO_LIMIT, type Move, type UndoView } from '../../shared/game';
import { startDeadline } from './deadline';
import { findPlayer } from './players';
import { refuse } from './refusal';
import type { GameState, PlayingGame, StartedGame, UndoEntry } from './state';
import { isPaused } from './table';

/** Returns `after` itself when the move changed nothing. */
export const recordUndo = <Game extends StartedGame>(
  before: PlayingGame,
  move: Move,
  playerId: string | null,
  after: Game,
): Game => {
  if (after === before) {
    return after;
  }

  const { phase, players, table, result } = before;
  const entry: UndoEntry = {
    move,
    player: playerId === null ? null : (findPlayer(before, playerId)?.name ?? null),
    snapshot: {
      phase,
      players,
      table: { ...table, deck: [], upcoming: [] },
      result,
    },
    drawn: table.deck.slice(0, Math.max(0, table.deck.length - after.table.deck.length)),
  };

  return { ...after, undo: [...before.undo, entry].slice(-UNDO_LIMIT) };
};

export const nextUndo = ({ undo }: GameState): UndoView | null => {
  const last = undo.at(-1);

  return last ? { move: last.move, player: last.player, depth: undo.length } : null;
};

/** Adds cards that a later effect took from the top of the deck to the last step, so its undo puts them back. */
export const keepDrawn = (before: PlayingGame, after: PlayingGame): PlayingGame => {
  const taken = before.table.deck.length - after.table.deck.length;
  const last = after.undo.at(-1);

  if (taken <= 0 || !last) {
    return after;
  }

  return {
    ...after,
    undo: [...after.undo.slice(0, -1), { ...last, drawn: [...last.drawn, ...before.table.deck.slice(0, taken)] }],
  };
};

/** Refused (`stale-undo`) unless `expected` names the move and the depth of the last step. */
export const undoLast = (state: GameState, nowMs: number, expected?: Pick<UndoView, 'move' | 'depth'>): PlayingGame => {
  const entry = state.undo.at(-1);

  if (state.phase === 'lobby' || !entry) {
    return refuse('nothing-to-undo');
  }

  if (expected && (expected.move !== entry.move || expected.depth !== state.undo.length)) {
    return refuse('stale-undo');
  }

  if (isPaused(state)) {
    return refuse('paused');
  }

  const { snapshot } = entry;
  const { turn } = snapshot.table;
  const { id, problem, durationMs } = state.table.turn;
  const table = {
    ...snapshot.table,
    deck: [...entry.drawn, ...state.table.deck],
    upcoming: state.table.upcoming,
    paused: false,
    turn: {
      ...turn,
      clock: null,
      ...(turn.id === id ? { problem, durationMs } : {}),
      ...(turn.step === 'stealing' && turn.stealWindow && !turn.thief?.selecting
        ? { stealWindow: startDeadline(turn.stealWindow.ms, nowMs) }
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
