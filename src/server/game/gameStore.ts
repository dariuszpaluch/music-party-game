import { HttpError, KvDocument, type Kv } from '@home/core';
import type { Hub } from '../realtime/hub';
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
 * Changes the game, saves it and pushes the fresh views. A change that throws (e.g. `refuse`) saves nothing.
 * @param game - The game document.
 * @param hub - Open screens.
 * @returns a function that applies one change.
 */
export const createChangeGame =
  (game: GameDocument, hub: Hub): ChangeGame =>
  async (change) => {
    const next = await game.update(change);
    hub.publish(next);
    return next;
  };
