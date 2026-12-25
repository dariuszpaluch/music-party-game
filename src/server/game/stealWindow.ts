import { STEAL_COST, type GameError } from '../../shared/game';
import { isOver } from './deadline';
import type { Player, StealingTurn, Table, Turn } from './state';

type StealWindowCheck = { ok: true; player: Player; turn: StealingTurn } | { ok: false; error: GameError };

/**
 * The one rule of who can steal in this Turn: null when the player can. In a Tie-break only the tied leaders can: the
 * others count as passed. It does not look at the Thief of the window: `spendRefusal` decides a Steal.
 */
export const playerStealRefusal = (
  { turn, tieBreak }: Table,
  { id, tokens }: Player,
): 'own-turn' | 'already-passed' | 'no-tokens' | null => {
  if (id === turn.playerId) {
    return 'own-turn';
  }

  const isOutsideTieBreak = !!tieBreak && !tieBreak.includes(id);
  const didPass = turn.step === 'stealing' && turn.passed.includes(id);

  if (isOutsideTieBreak || didPass) {
    return 'already-passed';
  }

  return tokens < STEAL_COST ? 'no-tokens' : null;
};

/** Whether the player passed, or counts as passed. */
export const hasPassed = (table: Table, player: Player): boolean =>
  playerStealRefusal(table, player) === 'already-passed';

/**
 * Whether the Steal window is open: the first check of a Steal and of a pass. `player` is undefined for an unknown id.
 * The caller first checks that the game runs and is not paused.
 */
export const checkStealWindow = (turn: Turn, player: Player | undefined, nowMs: number): StealWindowCheck => {
  if (turn.step !== 'stealing' || isOver(turn.stealWindow, nowMs)) {
    return { ok: false, error: 'not-stealing' };
  }

  if (!player) {
    return { ok: false, error: 'no-player' };
  }

  return { ok: true, player, turn };
};
