import { SKIP_COST, STEAL_COST, TRADE_COST, type GameError, type Spends } from '../../shared/game';
import { isOver } from './deadline';
import { findPlayer } from './players';
import { refuse } from './refusal';
import type { GameState, Player, Table } from './state';
import { deckIsEmpty } from './turn';

/** `nowMs` (milliseconds since 1970) only matters for a Steal: the Steal window has a deadline. */
export type SpendRequest =
  | { spend: 'skip' | 'trade'; playerId: string }
  | { spend: 'steal'; playerId: string; nowMs: number };

const deckRefusal = (table: Table): GameError | null => (deckIsEmpty(table) ? 'deck-empty' : null);

const skipRefusal = (table: Table, me: Player | undefined): GameError | null => {
  const { turn } = table;

  if (!me || turn.playerId !== me.id || turn.step !== 'placing') {
    return 'not-your-turn';
  }

  if (me.tokens < SKIP_COST) {
    return 'no-tokens';
  }

  return deckRefusal(table);
};

const tradeRefusal = (table: Table, me: Player | undefined): GameError | null => {
  if (!me) {
    return 'no-player';
  }

  if (table.turn.playerId === me.id && table.turn.step !== 'revealed') {
    return 'not-revealed';
  }

  if (me.tokens < TRADE_COST) {
    return 'no-tokens';
  }

  return deckRefusal(table);
};

const stealRefusal = (
  table: Table,
  me: Player | undefined,
  request: SpendRequest & { spend: 'steal' },
): GameError | null => {
  const { turn } = table;

  if (turn.step !== 'stealing' || (turn.stealWindow && isOver(turn.stealWindow, request.nowMs))) {
    return 'not-stealing';
  }

  if (turn.playerId === request.playerId) {
    return 'own-turn';
  }

  if (!me) {
    return 'no-player';
  }

  if (turn.passed.includes(me.id)) {
    return 'already-passed';
  }

  if (turn.thief) {
    return 'steal-taken';
  }

  return me.tokens < STEAL_COST ? 'no-tokens' : null;
};

/**
 * The code the Skip, Trade or Steal is refused with now, or null when the player may do it.
 * The rules refuse the Move with it, and the views show it, so the screens never work it out again.
 */
export const spendRefusal = (state: GameState, request: SpendRequest): GameError | null => {
  const { table } = state;

  if (state.phase !== 'playing' || !table) {
    return 'not-playing';
  }

  if (table.paused) {
    return 'paused';
  }

  const me = findPlayer(state, request.playerId);

  switch (request.spend) {
    case 'skip':
      return skipRefusal(table, me);
    case 'trade':
      return tradeRefusal(table, me);
    case 'steal':
      return stealRefusal(table, me, request);
  }
};

/** Throws the `Refusal` of `spendRefusal`. */
export const checkSpend = (state: GameState, request: SpendRequest): void => {
  const code = spendRefusal(state, request);

  if (code) {
    refuse(code);
  }
};

export const spendsOf = (state: GameState, playerId: string, nowMs: number): Spends => ({
  canSkipSong: !spendRefusal(state, { spend: 'skip', playerId }),
  canTrade: !spendRefusal(state, { spend: 'trade', playerId }),
  canSteal: !spendRefusal(state, { spend: 'steal', playerId, nowMs }),
});
