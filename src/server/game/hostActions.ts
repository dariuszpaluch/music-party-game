import { swapCard } from './cardsInPlay';
import { freezeDeadline, resumeDeadline } from './deadline';
import { findPlayer } from './players';
import { refuse } from './refusal';
import type { GameState } from './state';
import { endIfAllPassed } from './steal';
import { tableOf, unpausedTableOf } from './table';

/**
 * Freezes the steal window and the turn clock (the time left is kept); resume sets new deadlines, or reveals when a
 * removal in the pause left nobody who can steal.
 */
export const setPaused = (state: GameState, paused: boolean, nowMs: number = Date.now()): GameState => {
  const table = tableOf(state);

  if (table.paused === paused) {
    return state;
  }

  const { turn } = table;
  const pause = paused ? freezeDeadline : resumeDeadline;
  const clock = turn.clock && pause(turn.clock, nowMs);
  const thiefSelects = turn.thief?.selecting === true;
  const stealWindow =
    turn.step === 'stealing' && turn.stealWindow && !thiefSelects ? pause(turn.stealWindow, nowMs) : turn.stealWindow;

  return endIfAllPassed({ ...state, table: { ...table, paused, turn: { ...turn, clock, stealWindow } } });
};

/** "Powtórz turę": the next card, free. The old song stays switched on. Refused unless the turn is in the placing step and the game runs. */
export const repeatTurn = (state: GameState): GameState => {
  const { turn } = unpausedTableOf(state);

  if (turn.step !== 'placing') {
    return refuse('not-placing');
  }

  return swapCard(state) ?? refuse('deck-empty');
};

/** The same swap as `repeatTurn`. The caller must also add the song to the switched-off songs (`songs/`). */
export const omitSong = repeatTurn;

export const requirePhoneless = (state: GameState, playerId: string): void => {
  const player = findPlayer(state, playerId) ?? refuse('no-player');

  if (player.phone) {
    refuse('has-phone');
  }
};
