/** A rule said no to a Move. `message` is the refusal code; the app answers it as HTTP 400 `{ error: code }`. */
export class Refusal extends Error {}

/** Throws a `Refusal`. A change that throws saves nothing. */
export const refuse = (code: string): never => {
  throw new Refusal(code);
};
