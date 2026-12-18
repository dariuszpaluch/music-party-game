import { ASK_MS, type ClockName, type GameSettings, type Timer } from '../../shared/game';
import type { GameState } from './state';

const MS_PER_S = 1_000;

export type SettingsChange = { times?: Partial<GameSettings['times']> } & Partial<Omit<GameSettings, 'times'>>;

export const timerMs = (state: GameState, timer: Timer): number => state.settings.times[timer] * MS_PER_S;

export const clockMs = (state: GameState, clock: ClockName): number => {
  if (clock === 'ask') {
    return ASK_MS;
  }

  if (clock === 'answerStep') {
    return timerMs(state, state.settings.answerMode === 'voice' ? 'answerVoice' : 'answerType');
  }

  return timerMs(state, clock);
};

export const setSettings = (state: GameState, { times = {}, answerMode, songStart }: SettingsChange): GameState => ({
  ...state,
  settings: {
    times: { ...state.settings.times, ...times },
    answerMode: answerMode ?? state.settings.answerMode,
    songStart: songStart ?? state.settings.songStart,
  },
});
