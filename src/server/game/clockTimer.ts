// The one timer of the game clocks: the steal window and the clock of the turn (see `clock.ts`). The deadlines are
// saved in the game, so a restart arms the timer again, and the pure rule `finishClocks` decides what is due.
import { finishClocks, nextDeadline } from './clock';
import type { ChangeGame, GameDocument } from './gameStore';
import type { createTurnEffects } from './turnEffects';
import { recordUndo } from './undo';

type ClockTimerOptions = {
  game: GameDocument;
  changeGame: ChangeGame;
  effects: ReturnType<typeof createTurnEffects>;
  /** Clock in ms since 1970. */
  now: () => number;
  /** Length of the steal window a title timeout opens, instead of the setting (tests, e2e); undefined = the setting. */
  stealMs?: () => number | undefined;
};

/**
 * Creates the clock timer.
 * @param options - Game, change function, music effects, clock and the steal window length a title timeout uses.
 * @returns `sync`: arms one timer for the next saved deadline (none while paused). The app calls it after every change
 * and once at startup. `stop`: clears the timer for good.
 */
export const createClockTimer = ({ game, changeGame, effects, now, stealMs }: ClockTimerOptions) => {
  let timer: NodeJS.Timeout | undefined;
  let stopped = false;

  /** A deadline passed: apply the rule of the clock that ran out, unless paused or changed meanwhile. */
  const fire = async (): Promise<void> => {
    if (stopped) return;
    try {
      const before = (await game.get()).table?.turn.step;
      let advanced = false;
      const after = await changeGame((state) => {
        const due = finishClocks(state, now(), stealMs?.());
        advanced = due?.move === 'next';
        // "Następny" is a move of the host, not of the player whose turn it was
        if (!due?.move) return due?.state ?? state;
        return recordUndo(state, due.move, advanced ? null : (state.table?.turn.playerId ?? null), due.state);
      });
      if (advanced) await (after.phase === 'ended' ? effects.pauseTurn() : effects.playTurn());
      else if (before !== 'revealed' && after.table?.turn.step === 'revealed') await effects.revealTurn();
      // A timer can fire a millisecond early: arm again for what is left
      await sync();
    } catch (error) {
      console.error('[music-party] game clock failed:', error instanceof Error ? error.message : error);
    }
  };

  const sync = async (): Promise<void> => {
    clearTimeout(timer);
    if (stopped) return;
    const at = nextDeadline(await game.get());
    if (at === null || stopped) return;
    // unref: a pending clock must not keep a test or a shutting-down server alive
    timer = setTimeout(() => void fire(), Math.max(0, at - now())).unref();
  };

  /** Clears the timer for good (shutdown, end of a test): later `sync` calls arm nothing. */
  const stop = (): void => {
    stopped = true;
    clearTimeout(timer);
  };

  return { sync, stop };
};

export type ClockTimer = ReturnType<typeof createClockTimer>;
