import { HttpError, KvDocument, type Kv } from '../core';
import type { Hub } from '../realtime/hub';
import { describeChange, type Log } from './gameLog';
import { gameSchema, newGame, type GameState } from './state';

export type GameDocument = KvDocument<GameState>;

/** A missing document reads as an empty lobby. */
export const createGameDocument = (store: Kv): GameDocument => new KvDocument(store, 'game', gameSchema, newGame);

/** A rule refused the change: `jsonErrorHandler` answers 400 `{ error: code }`. */
export const refuse = (code: string): never => {
  throw new HttpError(400, code);
};

export type ChangeGame = (change: (state: GameState) => GameState) => Promise<GameState>;

/** A change that throws (e.g. `refuse`) saves nothing. */
export const createChangeGame =
  (game: GameDocument, hub: Hub, log: Log = () => undefined): ChangeGame =>
  async (change) => {
    let prev: GameState | undefined;
    const next = await game.update((state) => {
      prev = state;

      return change(state);
    });

    if (prev) {
      describeChange(prev, next).forEach(log);
    }

    hub.publish(next);

    return next;
  };
