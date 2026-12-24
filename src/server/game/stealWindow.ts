import type { GameError } from '../../shared/game';
import { isOver } from './deadline';
import type { Player, StealingTurn, Turn } from './state';

type StealWindowCheck = { ok: true; player: Player; turn: StealingTurn } | { ok: false; error: GameError };

/**
 * Whether the Steal window is open for this player: the first check of a Steal and of a pass. `player` is undefined for
 * an unknown id. The caller first checks that the game runs and is not paused.
 */
export const checkStealWindow = (turn: Turn, player: Player | undefined, nowMs: number): StealWindowCheck => {
  if (turn.step !== 'stealing' || isOver(turn.stealWindow, nowMs)) {
    return { ok: false, error: 'not-stealing' };
  }

  if (!player) {
    return { ok: false, error: 'no-player' };
  }

  return turn.playerId === player.id ? { ok: false, error: 'own-turn' } : { ok: true, player, turn };
};
