// What each screen may see. Every byte a browser gets about the game goes through these functions.
// Before the reveal no view holds anything of the current song (the turn card is read only once it is revealed).
import { createHash } from 'crypto';
import {
  type HostView,
  type PlayerView,
  type PublicCard,
  type PublicPlayer,
  type RemovedView,
  type StealWindow,
  type TableView,
} from '../../shared/game';
import { targetReached } from './ending';
import { placementIsRight } from './turn';
import { nextUndo } from './undo';
import type { Card, GameState, Player, Table, Turn } from './state';

/**
 * A face-up card without its Spotify id.
 * @param card - Stored card.
 * @returns the public part.
 */
const publicCard = ({ title, artist, year }: Card): PublicCard => ({ title, artist, year });

/**
 * A short name for the turn of a card. A host click names it, so a late click cannot judge the next turn.
 * @param trackId - Spotify id of the turn's card.
 * @returns a hash that does not give the id away.
 */
export const turnIdOf = (trackId: string): string => createHash('sha256').update(trackId).digest('hex').slice(0, 12);

/**
 * A player without the seat token.
 * @param player - Stored player.
 * @returns the public part.
 */
const publicPlayer = ({ id, name, color, phone, tokens, timeline, stats }: Player): PublicPlayer => ({
  id,
  name,
  color,
  phone,
  tokens,
  timeline: timeline.map(publicCard),
  stats,
});

/**
 * The steal window of a turn: who picked which gap, and the time left. Never the song.
 * @param turn - The current turn.
 * @param paused - Whether the game is paused.
 * @param nowMs - The time now (ms since 1970).
 * @returns the window, or null when the turn is not in the steal step.
 */
const stealWindow = (turn: Turn, paused: boolean, nowMs: number): StealWindow | null =>
  turn.step === 'stealing'
    ? {
        remainingMs: turn.stealEndsAt === null ? (turn.stealRemaining ?? 0) : Math.max(0, turn.stealEndsAt - nowMs),
        frozen: paused,
        durationMs: turn.stealMs,
        picks: turn.steals,
      }
    : null;

/**
 * The running game as every screen may see it: no deck, no discard pile, the song only after the reveal.
 * @param table - Stored table.
 * @param players - Everybody at the table (the reveal says which steals were right).
 * @param nowMs - The time now (ms since 1970).
 * @param lastRound - Whether someone has reached the target and the game is still running.
 * @returns the table view.
 */
const tableView = (
  { paused, pending, round, target, order, editions, turn, lastTrade }: Table,
  players: readonly Player[],
  nowMs: number,
  lastRound: boolean,
): TableView => ({
  paused,
  pending,
  round,
  target,
  order,
  editions,
  turn: {
    playerId: turn.playerId,
    step: turn.step,
    gap: turn.gap,
    steal: stealWindow(turn, paused, nowMs),
    reveal:
      turn.step === 'revealed' && turn.outcome
        ? {
            turnId: turnIdOf(turn.card.trackId),
            card: publicCard(turn.card),
            cover: turn.cover,
            outcome: turn.outcome,
            answer: turn.answer,
            steals: turn.steals.map((pick) => ({
              ...pick,
              right: placementIsRight(
                players.find(({ id }) => id === turn.playerId)?.timeline ?? [],
                pick.gap,
                turn.card.year,
              ),
            })),
            stolenBy: turn.stolenBy,
          }
        : null,
  },
  // A traded card is face up (it never was the song of a turn), so it may be shown
  trade: lastTrade && { id: lastTrade.id, playerId: lastTrade.playerId, card: publicCard(lastTrade.card) },
  lastRound,
});

/**
 * The table of a state for a view.
 * @param state - Current game.
 * @param nowMs - The time now (ms since 1970).
 * @returns the table view, or null in the lobby.
 */
const tableOfView = (state: GameState, nowMs: number): TableView | null =>
  state.table && tableView(state.table, state.players, nowMs, state.phase === 'playing' && targetReached(state));

/**
 * The host screen (the TV): everyone at the table, the turn and why the song does not play.
 * @param state - Current game.
 * @param nowMs - The time now (ms since 1970); the steal countdown is computed from it.
 * @returns the host view.
 */
export const hostView = (state: GameState, nowMs: number = Date.now()): HostView => ({
  phase: state.phase,
  undo: nextUndo(state),
  players: state.players.map(publicPlayer),
  table: tableOfView(state, nowMs),
  problem: state.table?.turn.problem ?? null,
  target: state.target,
  standings: state.result,
});

/**
 * One phone: the table plus its own seat. Music problems are the host's to fix, so phones do not get them.
 * @param state - Current game.
 * @param playerId - The phone's player.
 * @param nowMs - The time now (ms since 1970).
 * @returns the view; `{ removed: true }` for a player the host removed; undefined for an unknown player.
 */
export const playerView = (
  state: GameState,
  playerId: string,
  nowMs: number = Date.now(),
): PlayerView | RemovedView | undefined => {
  const me = state.players.find((player) => player.id === playerId);
  if (!me) return state.removed.some(({ id }) => id === playerId) ? { removed: true } : undefined;
  return {
    phase: state.phase,
    me: publicPlayer(me),
    players: state.players.map(publicPlayer),
    table: tableOfView(state, nowMs),
    standings: state.result,
  };
};
