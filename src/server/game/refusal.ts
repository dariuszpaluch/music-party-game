import type { GameError, JoinError } from '../../shared/game';
import type { GameDocument } from './gameStore';

type RefusalCode = GameError | JoinError;

/** A rule said no to a Move. `message` is the refusal code; the app answers it as HTTP 400 `{ error: code }`. */
export class Refusal extends Error {
  constructor(code: RefusalCode) {
    super(code);
  }
}

/** Throws a `Refusal`. A change that throws saves nothing. */
export const refuse = (code: RefusalCode): never => {
  throw new Refusal(code);
};

/** For the music that must not take the speaker from the song of a Turn. A paused game runs too. */
export const refuseWhileGameRuns = async (game: Pick<GameDocument, 'get'>): Promise<void> => {
  if ((await game.get()).phase === 'playing') {
    refuse('already-started');
  }
};
