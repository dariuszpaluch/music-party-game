// The host's game settings: the clocks, the default answer mode and the song start. Every clock reads its time with `timerMs` when it
// starts and keeps it in the game, so a change applies from the next clock and never moves a running one.
import { ASK_MS, type ClockName, type GameSettings, type Timer } from '../../shared/game';
import type { GameState } from './state';

const MS_PER_S = 1_000;

/** What the host changes at once: some times, the answer mode and the song start. */
export type SettingsChange = { times?: Partial<GameSettings['times']> } & Partial<Omit<GameSettings, 'times'>>;

/**
 * The time of a clock from the settings.
 * @param state - Current game.
 * @param timer - Which clock.
 * @returns the time in ms.
 */
export const timerMs = (state: GameState, timer: Timer): number => state.settings.times[timer] * MS_PER_S;

/**
 * The time of a turn clock. The title clock takes the time of the answer mode at its start; the ask clock has a fixed time.
 * @param state - Current game.
 * @param clock - Which clock.
 * @returns the time in ms.
 */
export const clockMs = (state: GameState, clock: ClockName): number => {
  if (clock === 'ask') return ASK_MS;
  if (clock === 'title') return timerMs(state, state.settings.answerMode === 'voice' ? 'titleVoice' : 'titleType');
  return timerMs(state, clock);
};

/**
 * Changes the settings, in the lobby or during a game. Running clocks keep their times.
 * @param state - Current game.
 * @param change - The times, the answer mode and the song start to change; the rest stays.
 * @returns the game with the new settings.
 */
export const setSettings = (state: GameState, { times = {}, answerMode, songStart }: SettingsChange): GameState => ({
  ...state,
  settings: {
    times: { ...state.settings.times, ...times },
    answerMode: answerMode ?? state.settings.answerMode,
    songStart: songStart ?? state.settings.songStart,
  },
});
