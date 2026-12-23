import type { GameError } from '../../shared/game';
import { isOver } from './deadline';
import type { Player, Turn } from './state';

type StealWindowCheck = { ok: true; player: Player } | { ok: false; error: GameError };

/**
 * Whether the Steal window is open for this player: the first check of a Steal and of a pass. `player` is undefined for
 * an unknown id. The caller first checks that the game runs and is not paused.
 */
export const checkStealWindow = (
  turn: Turn,
  player: Player | undefined,
  { playerId, nowMs }: { playerId: string; nowMs: number },
): StealWindowCheck => {
  if (turn.step !== 'stealing' || (turn.stealWindow && isOver(turn.stealWindow, nowMs))) {
    return { ok: false, error: 'not-stealing' };
  }

  if (turn.playerId === playerId) {
    return { ok: false, error: 'own-turn' };
  }

  return player ? { ok: true, player } : { ok: false, error: 'no-player' };
};
