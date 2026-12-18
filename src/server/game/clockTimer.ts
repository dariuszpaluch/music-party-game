import { finishClocks, nextDeadline } from './clock';
import type { ChangeGame, GameDocument } from './gameStore';
import type { createTurnEffects } from './turnEffects';
import { recordUndo } from './undo';

type ClockTimerOptions = {
  game: GameDocument;
  changeGame: ChangeGame;
  effects: ReturnType<typeof createTurnEffects>;
  now: () => number;
  stealMs?: () => number | undefined;
};

export const RETRY_MS = 5_000;

/** `sync` arms one timer for the next saved deadline. Call it after every change and at startup. */
export const createClockTimer = ({ game, changeGame, effects, now, stealMs }: ClockTimerOptions) => {
  let timer: NodeJS.Timeout | undefined;
  let stopped = false;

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

        if (!due?.move) {
          return due?.state ?? state;
        }

        const actorId = advanced ? null : (state.table?.turn.playerId ?? null);

        return recordUndo(state, due.move, actorId, due.state);
      });

      if (advanced) {
        await (after.phase === 'ended' ? effects.pauseTurn() : effects.playTurn());
      } else if (before !== 'revealed' && after.table?.turn.step === 'revealed') {
        await effects.revealTurn();
      }

      await sync();
    } catch (error) {
      console.error('[music-party] game clock failed:', error instanceof Error ? error.message : error);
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

    timer = setTimeout(() => void fire(), Math.max(0, at - now())).unref();
  };

  const stop = (): void => {
    stopped = true;
    clearTimeout(timer);
  };

  return { sync, stop };
};

export type ClockTimer = ReturnType<typeof createClockTimer>;
