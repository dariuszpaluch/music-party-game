import type { GameError, JoinError } from '../../shared/game';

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
