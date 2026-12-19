import type {
  HostView,
  PlayerView,
  PublicCard,
  PublicPlayer,
  RemovedView,
  StealPick,
  StealWindow,
  TableView,
} from '../../shared/game';
import { clockView } from './clock';
import { targetReached } from './ending';
import { clockMs } from './settings';
import type { Card, GameState, Player, Table, Turn } from './state';
import { nextUndo } from './undo';

const publicCard = ({ title, artist, year }: Card): PublicCard => ({ title, artist, year });

const publicPlayer = ({ id, name, color, avatar, phone, tokens, timeline, stats }: Player): PublicPlayer => ({
  id,
  name,
  color,
  avatar,
  phone,
  tokens,
  timeline: timeline.map(publicCard),
  stats,
});

// shortcut: the view fields of a Position still say `gap` (also in `tableView`). The screens move to Position later, then this mapping goes.
const stealPicks = ({ steals }: Turn): StealPick[] =>
  steals.map(({ playerId, position }) => ({ playerId, gap: position }));

const stealWindow = (turn: Turn, paused: boolean, nowMs: number): StealWindow | null =>
  turn.step === 'stealing'
    ? {
        remainingMs: turn.stealEndsAt === null ? (turn.stealRemaining ?? 0) : Math.max(0, turn.stealEndsAt - nowMs),
        frozen: paused || turn.stealEndsAt === null,
        durationMs: turn.stealMs,
        picks: stealPicks(turn),
        thief: turn.thief,
        passed: turn.passed,
      }
    : null;

const tableView = (
  { paused, turnSkip, round, target, order, collections, turn, lastTrade, tieBreak }: Table,
  nowMs: number,
  lastRound: boolean,
): TableView => ({
  paused,
  turnSkip,
  round,
  target,
  order,
  collections,
  turn: {
    playerId: turn.playerId,
    step: turn.step,
    gap: turn.step === 'placing' ? null : turn.position,
    pickedGap: turn.step === 'placing' ? turn.position : null,
    selectedGap: turn.step === 'placing' && turn.selected !== turn.position ? turn.selected : null,
    steal: stealWindow(turn, paused, nowMs),
    clock: clockView(turn, nowMs),
    ask: turn.ask,
    reveal:
      turn.step === 'revealed' && turn.outcome
        ? {
            turnId: turn.id,
            card: publicCard(turn.card),
            cover: turn.cover,
            outcome: turn.outcome,
            answer: turn.answer,
            steals: stealPicks(turn),
            stolenBy: turn.stolenBy,
          }
        : null,
  },
  trade: lastTrade && { id: lastTrade.id, playerId: lastTrade.playerId, card: publicCard(lastTrade.card) },
  lastRound,
  tieBreak,
});

const tableOfView = (state: GameState, nowMs: number): TableView | null =>
  state.table && tableView(state.table, nowMs, state.phase === 'playing' && targetReached(state));

export const hostView = (state: GameState, nowMs: number = Date.now()): HostView => ({
  phase: state.phase,
  undo: nextUndo(state),
  players: state.players.map(publicPlayer),
  table: tableOfView(state, nowMs),
  turnId: state.table ? state.table.turn.id : null,
  problem: state.table?.turn.problem ?? null,
  songDurationMs: state.table?.turn.durationMs ?? null,
  revealedSpotifyId: state.table?.turn.step === 'revealed' ? state.table.turn.card.spotifyId : null,
  target: state.target,
  settings: state.settings,
  standings: state.result,
});

/** `{ removed: true }` for a removed player, undefined for an unknown one. A phone never gets the music problem: the host fixes it. */
export const playerView = (
  state: GameState,
  playerId: string,
  nowMs: number = Date.now(),
): PlayerView | RemovedView | undefined => {
  const me = state.players.find((player) => player.id === playerId);

  if (!me) {
    return state.removed.some(({ id }) => id === playerId) ? { removed: true } : undefined;
  }

  return {
    phase: state.phase,
    answerMode: state.settings.answerMode,
    answerMs: clockMs(state, 'answerStep'),
    me: publicPlayer(me),
    players: state.players.map(publicPlayer),
    table: tableOfView(state, nowMs),
    standings: state.result,
    selectedGap:
      state.phase === 'playing' && state.table?.turn.playerId === playerId && state.table.turn.step === 'placing'
        ? state.table.turn.selected
        : null,
  };
};
