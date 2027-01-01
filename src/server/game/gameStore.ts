import { KvDocument, type Kv } from '../core';
import type { Hub } from '../realtime/hub';
import { describeChange, type Log } from './gameLog';
import { gameSchema, newGame, type GameState } from './state';

export type GameDocument = KvDocument<GameState>;

/** A missing document reads as an empty lobby. */
export const createGameDocument = (store: Kv): GameDocument =>
  new KvDocument(store, 'game', { schema: gameSchema, defaults: newGame });

/** The saved state before and after one change. */
export type GameChange = { before: GameState; after: GameState };

export type ChangeGame = (change: (state: GameState) => GameState) => Promise<GameChange>;

/** A change that throws (e.g. a `Refusal`) saves nothing. */
export const createChangeGame =
  (game: GameDocument, hub: Hub, log: Log = () => undefined): ChangeGame =>
  async (change) => {
    let before: GameState | undefined;
    const after = await game.update((state) => {
      before = state;

      return change(state);
    });

    if (!before) {
      throw new Error('the game document did not run the change');
    }

    describeChange({ prev: before, next: after }).forEach(log);
    hub.publish(after);

    return { before, after };
  };
