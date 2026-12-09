// The timer that ends the steal window. The deadline is saved in the game, so a restart arms the timer again and the
// pure rule `finishSteal` decides whether it is time to reveal.
import type { ChangeGame, GameDocument } from './gameStore';
import { finishSteal } from './steal';
import type { createTurnEffects } from './turnEffects';
import { recordUndo } from './undo';

type StealTimerOptions = {
  game: GameDocument;
  changeGame: ChangeGame;
  effects: ReturnType<typeof createTurnEffects>;
  /** Clock in ms since 1970. */
  now: () => number;
};

/**
 * Creates the steal timer.
 * @param options - Game, change function, music effects and clock.
 * @returns `sync`: call it after anything that may open, freeze or end the window (lock-in, pause, resume, removing a
 * player) and once at startup. It arms one timer for the saved deadline; a paused game arms none.
 */
export const createStealTimer = ({ game, changeGame, effects, now }: StealTimerOptions) => {
  let timer: NodeJS.Timeout | undefined;

  /** The deadline passed: reveal if the window is still open and not paused. */
  const fire = async (): Promise<void> => {
    try {
      const before = (await game.get()).table?.turn.step;
      const after = await changeGame((state) =>
        recordUndo(state, 'reveal', state.table?.turn.playerId ?? null, finishSteal(state, now())),
      );
      if (before === 'stealing' && after.table?.turn.step === 'revealed') await effects.revealTurn();
      // A timer can fire a millisecond early: arm again for what is left
      else if (after.table?.turn.step === 'stealing') await sync();
    } catch (error) {
      console.error('[music-party] steal reveal failed:', error instanceof Error ? error.message : error);
    }
  };

  const sync = async (): Promise<void> => {
    clearTimeout(timer);
    const table = (await game.get()).table;
    const endsAt = table?.turn.stealEndsAt;
    if (!table || table.paused || table.turn.step !== 'stealing' || endsAt == null) return;
    // unref: a pending window must not keep a test or a shutting-down server alive
    timer = setTimeout(() => void fire(), Math.max(0, endsAt - now())).unref();
  };

  return { sync };
};

export type StealTimer = ReturnType<typeof createStealTimer>;
