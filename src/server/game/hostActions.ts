import type { GameError } from '../../shared/game';
import { swapCard } from './cardsInPlay';
import { freezeDeadline, resumeDeadline } from './deadline';
import { deckIsEmpty } from './deck';
import { findPlayer } from './players';
import { refuse } from './refusal';
import type { GameState, PlayingGame, Turn } from './state';
import { endIfAllPassed } from './steal';
import { playingGame } from './table';

/**
 * Freezes the steal window and the turn clock (the time left is kept); resume sets new deadlines, or reveals when a
 * removal in the pause left nobody who can steal.
 */
export const setPaused = (state: GameState, paused: boolean, nowMs: number = Date.now()): PlayingGame => {
  const game = playingGame(state);
  const { table } = game;

  if (table.paused === paused) {
    return game;
  }

  const { turn } = table;
  const pause = paused ? freezeDeadline : resumeDeadline;
  const withClock = <Step extends Turn>(step: Step): Step => ({
    ...step,
    clock: step.clock && pause(step.clock, nowMs),
  });
  const withWindow = (step: Turn): Turn =>
    step.step === 'stealing' && !step.thief?.selecting
      ? { ...step, stealWindow: pause(step.stealWindow, nowMs) }
      : step;

  return endIfAllPassed({ ...game, table: { ...table, paused, turn: withWindow(withClock(turn)) } });
};

const songChangeRefusal = ({ table }: PlayingGame): GameError | null => {
  if (table.paused) {
    return 'paused';
  }

  if (table.turn.step !== 'placing') {
    return 'not-placing';
  }

  return deckIsEmpty(table) ? 'deck-empty' : null;
};

/** If `repeatTurn` and `omitSong` are possible now. A Card that still loads counts as a Card of the Deck. */
export const canChangeSong = (state: PlayingGame): boolean => !songChangeRefusal(state);

/** "Powtórz turę": the next card, free. The old song stays switched on. Refused unless the turn is in the placing step and the game is not paused. */
export const repeatTurn = (state: PlayingGame): PlayingGame => {
  const code = songChangeRefusal(state);

  if (code) {
    return refuse(code);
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
