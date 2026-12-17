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

/** How long to wait before a clock change that was refused (Spotify is down) is tried again. */
export const RETRY_MS = 5_000;

/** `sync` arms one timer for the next saved deadline (none while paused). The app calls it after every change and at startup. */
export const createClockTimer = ({ game, changeGame, effects, now, stealMs }: ClockTimerOptions) => {
  let timer: NodeJS.Timeout | undefined;
  let stopped = false;

  /** A deadline passed: apply the rule of the clock that ran out, unless paused or changed meanwhile. */
  const fire = async (): Promise<void> => {
    if (stopped) {
      return;
    }

    try {
      const before = (await game.get()).table?.turn.step;
      let advanced = false;
      const after = await changeGame((state) => {
        const due = finishClocks(state, now(), stealMs?.());
        advanced = due?.move === 'next';

        // "Następny" is a move of the host, not of the player whose turn it was
        if (!due?.move) {
          return due?.state ?? state;
        }

        return recordUndo(state, due.move, advanced ? null : (state.table?.turn.playerId ?? null), due.state);
      });

      if (advanced) {
        await (after.phase === 'ended' ? effects.pauseTurn() : effects.playTurn());
      } else if (before !== 'revealed' && after.table?.turn.step === 'revealed') {
        await effects.revealTurn();
      }

      // A timer can fire a millisecond early: arm again for what is left
      await sync();
    } catch (error) {
      console.error('[music-party] game clock failed:', error instanceof Error ? error.message : error);
      // The change was refused, so the deadline stays in the past: without a new timer nothing would run it
      clearTimeout(timer);

      if (!stopped) {
        timer = setTimeout(() => void fire(), RETRY_MS).unref();
      }
    }
  };

  const sync = async (): Promise<void> => {
    clearTimeout(timer);

    if (stopped) {
      return;
    }

    const at = nextDeadline(await game.get());

    if (at === null || stopped) {
      return;
    }

    // unref: a pending clock must not keep a test or a shutting-down server alive
    timer = setTimeout(() => void fire(), Math.max(0, at - now())).unref();
  };

  const stop = (): void => {
    stopped = true;
    clearTimeout(timer);
  };

  return { sync, stop };
};

export type ClockTimer = ReturnType<typeof createClockTimer>;
