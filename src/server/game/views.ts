// What each screen may see. Every byte a browser gets about the game goes through these functions.
// Before the reveal no view holds anything of the current song (the turn card is read only once it is revealed).
import { createHash } from 'crypto';
import type { HostView, PlayerView, PublicCard, PublicPlayer, RemovedView, TableView } from '../../shared/game';
import type { Card, GameState, Player, Table } from './state';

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
const publicPlayer = ({ id, name, color, phone, tokens, timeline }: Player): PublicPlayer => ({
  id,
  name,
  color,
  phone,
  tokens,
  timeline: timeline.map(publicCard),
});

/**
 * The running game as every screen may see it: no deck, no discard pile, the song only after the reveal.
 * @param table - Stored table.
 * @returns the table view.
 */
const tableView = ({ paused, pending, round, target, order, editions, turn, lastTrade }: Table): TableView => ({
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
    reveal:
      turn.step === 'revealed' && turn.outcome
        ? {
            turnId: turnIdOf(turn.card.trackId),
            card: publicCard(turn.card),
            cover: turn.cover,
            outcome: turn.outcome,
            answer: turn.answer,
          }
        : null,
  },
  // A traded card is face up (it never was the song of a turn), so it may be shown
  trade: lastTrade && { id: lastTrade.id, playerId: lastTrade.playerId, card: publicCard(lastTrade.card) },
});

/**
 * The host screen (the TV): everyone at the table, the turn and why the song does not play.
 * @param state - Current game.
 * @returns the host view.
 */
export const hostView = (state: GameState): HostView => ({
  phase: state.phase,
  players: state.players.map(publicPlayer),
  table: state.table && tableView(state.table),
  problem: state.table?.turn.problem ?? null,
});

/**
 * One phone: the table plus its own seat. Music problems are the host's to fix, so phones do not get them.
 * @param state - Current game.
 * @param playerId - The phone's player.
 * @returns the view; `{ removed: true }` for a player the host removed; undefined for an unknown player.
 */
export const playerView = (state: GameState, playerId: string): PlayerView | RemovedView | undefined => {
  const me = state.players.find((player) => player.id === playerId);
  if (!me) return state.removed.some(({ id }) => id === playerId) ? { removed: true } : undefined;
  return {
    phase: state.phase,
    me: publicPlayer(me),
    players: state.players.map(publicPlayer),
    table: state.table && tableView(state.table),
  };
};
