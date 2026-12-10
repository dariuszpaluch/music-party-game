// The host's game settings: the clocks and the default answer mode. Every clock reads its time with `timerMs` when it
// starts and keeps it in the game, so a change applies from the next clock and never moves a running one.
import type { GameSettings, Timer } from '../../shared/game';
import type { GameState } from './state';

const MS_PER_S = 1_000;

/** What the host changes at once: some times and the answer mode. */
export type SettingsChange = { times?: Partial<GameSettings['times']>; answerMode?: GameSettings['answerMode'] };

/**
 * The time of a clock from the settings.
 * @param state - Current game.
 * @param timer - Which clock.
 * @returns the time in ms.
 */
export const timerMs = (state: GameState, timer: Timer): number => state.settings.times[timer] * MS_PER_S;

/**
 * Changes the settings, in the lobby or during a game. Running clocks keep their times.
 * @param state - Current game.
 * @param change - The times and the answer mode to change; the rest stays.
 * @returns the game with the new settings.
 */
export const setSettings = (state: GameState, { times = {}, answerMode }: SettingsChange): GameState => ({
  ...state,
  settings: {
    times: { ...state.settings.times, ...times },
    answerMode: answerMode ?? state.settings.answerMode,
  },
});
