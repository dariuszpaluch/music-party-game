import { nextDeadline } from './clock';
import type { ChangeGame, GameDocument } from './gameStore';
import { playMove } from './move';

type ClockTimerOptions = {
  game: GameDocument;
  /** Plays the music of the change too. */
  changeGame: ChangeGame;
  now: () => number;
};

export const RETRY_MS = 5_000;

/** `sync` arms one timer for the next saved deadline. Call it after every change and at startup. */
export const createClockTimer = ({ game, changeGame, now }: ClockTimerOptions) => {
  let timer: NodeJS.Timeout | undefined;
  let stopped = false;

  const fire = async (): Promise<void> => {
    if (stopped) {
      return;
    }

    try {
      await changeGame((state) => playMove(state, { kind: 'clock-end' }, now()));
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
