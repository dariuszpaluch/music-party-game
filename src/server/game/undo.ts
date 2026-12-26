// Idea from Needledrop (MIT): undo as a stack of state snapshots.
import { UNDO_LIMIT, type Move, type UndoView } from '../../shared/game';
import { startDeadline } from './deadline';
import { playerAtTable } from './players';
import { refuse } from './refusal';
import type { GameState, PlayingGame, StartedGame, Turn, UndoEntry } from './state';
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
    player: playerId === null ? null : playerAtTable(before, playerId).name,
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

const restoredTurn = (before: Turn, now: Turn, nowMs: number): Turn => {
  const { problem, durationMs } = before.id === now.id ? now : before;
  const turn: Turn = { ...before, problem, durationMs, clock: null };

  // The cover can come after the move, so the snapshot can miss it.
  if (turn.step === 'revealed' && now.step === 'revealed' && turn.card.songId === now.card.songId) {
    return { ...turn, cover: now.cover };
  }

  return turn.step === 'stealing' && !turn.thief?.selecting
    ? { ...turn, stealWindow: startDeadline(turn.stealWindow.ms, nowMs) }
    : turn;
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
  const table = {
    ...snapshot.table,
    deck: [...entry.drawn, ...state.table.deck],
    upcoming: state.table.upcoming,
    paused: false,
    turn: restoredTurn(snapshot.table.turn, state.table.turn, nowMs),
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
