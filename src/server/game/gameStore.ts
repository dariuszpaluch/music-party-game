import { HttpError, KvDocument, type Kv } from '@home/core';

import type { Hub } from '../realtime/hub';
import { describeChange, type Log } from './gameLog';
import { gameSchema, newGame, type GameState } from './state';

/** The one game of the app, saved as one kv document. */
export type GameDocument = KvDocument<GameState>;

/**
 * Opens the game document.
 * @param store - The app kv store; tests pass `new KvStore(':memory:')`.
 * @returns the document; a missing one reads as an empty lobby.
 */
export const createGameDocument = (store: Kv): GameDocument => new KvDocument(store, 'game', gameSchema, newGame);

/** A rule refused the change: `jsonErrorHandler` answers 400 `{ error: code }`. */
export const refuse = (code: string): never => {
  throw new HttpError(400, code);
};

/** Applies one change to the game, saves it and pushes the views. */
export type ChangeGame = (change: (state: GameState) => GameState) => Promise<GameState>;

/**
 * Changes the game, saves it, logs what happened and pushes the fresh views. A change that throws (e.g. `refuse`)
 * saves nothing.
 * @param game - The game document.
 * @param hub - Open screens.
 * @param log - Where the lines about the change go; default: nowhere (tests).
 * @returns a function that applies one change.
 */
export const createChangeGame =
  (game: GameDocument, hub: Hub, log: Log = () => undefined): ChangeGame =>
  async (change) => {
    let prev: GameState | undefined;
    const next = await game.update((state) => {
      prev = state;
      return change(state);
    });
    if (prev) describeChange(prev, next).forEach(log);
    hub.publish(next);
    return next;
  };
