import { AsyncLocalStorage } from 'node:async_hooks';

import { ASK_MS, STEAL_SHOWN_MS, type ClockName, type GameSettings, type ClockSetting } from '../../shared/game';
import { findPlayer } from './players';
import { refuse } from './refusal';
import type { GameState } from './state';

const MS_PER_S = 1_000;

export type SettingsChange = { times?: Partial<GameSettings['times']> } & Partial<Omit<GameSettings, 'times'>>;

/** Test-only clock lengths in ms. `stealMs` 0 means no Steal window. `clockMs` is the length of every Turn clock. */
export type ClockOverride = { stealMs?: number; clockMs?: number };

const override = new AsyncLocalStorage<ClockOverride>();

/** Runs `change` with these lengths in place of the settings. Tests and the simulator use it to shorten the clocks. */
export const withClockOverride = <T>(lengths: ClockOverride, change: () => T): T => override.run(lengths, change);

export const clockSettingMs = (state: GameState, setting: ClockSetting): number =>
  (setting === 'steal' ? override.getStore()?.stealMs : undefined) ?? state.settings.times[setting] * MS_PER_S;

/** How long the Steal window runs on after the Thief's Confirmed selection. */
export const stealShownMs = (): number => override.getStore()?.stealMs ?? STEAL_SHOWN_MS;

export const clockMs = (state: GameState, clock: ClockName): number => {
  const fixedMs = override.getStore()?.clockMs;

  if (fixedMs !== undefined) {
    return fixedMs;
  }

  if (clock === 'ask') {
    return ASK_MS;
  }

  if (clock === 'answerStep') {
    return clockSettingMs(state, state.settings.answerMode === 'voice' ? 'answerVoice' : 'answerType');
  }

  return clockSettingMs(state, clock);
};

const checkedPhoneHost = (state: GameState, playerId: string | null): string | null =>
  playerId === null || findPlayer(state, playerId)?.phone ? playerId : refuse('no-player');

/** Refuses `no-player` for a Phone host who is not a player with a phone. */
export const setSettings = <Game extends GameState>(
  state: Game,
  { times = {}, answerMode, songStart, phoneHost }: SettingsChange,
): Game => ({
  ...state,
  settings: {
    times: { ...state.settings.times, ...times },
    answerMode: answerMode ?? state.settings.answerMode,
    songStart: songStart ?? state.settings.songStart,
    phoneHost: phoneHost === undefined ? state.settings.phoneHost : checkedPhoneHost(state, phoneHost),
  },
});
