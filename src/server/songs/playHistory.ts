import { z } from 'zod';

import { KvDocument, type Kv } from '../core';

const BEST_CHANCE_OF_PLAYED = 0.5;
const GAMES_TO_BEST_CHANCE = 5;

const historySchema = z.object({
  finishedGames: z.number().int().nonnegative(),
  lastGameOf: z.record(z.string(), z.number().int().positive()),
});
type History = z.infer<typeof historySchema>;

/** From 0 (not included) to 1, the chance of a Song that was in no game. */
export type ChanceOf = (spotifyId: string) => number;

export type PlayHistory = ReturnType<typeof createPlayHistory>;

const withSongs = (history: History, spotifyIds: readonly string[]): History => ({
  ...history,
  lastGameOf: {
    ...history.lastGameOf,
    ...Object.fromEntries(spotifyIds.map((spotifyId) => [spotifyId, history.finishedGames + 1])),
  },
});

/** The last game of each Song, so a Song that was in a recent game has a lower chance in the next one. */
export const createPlayHistory = ({ store }: { store: Kv }) => {
  const doc = new KvDocument<History>(store, 'playHistory', historySchema, () => ({
    finishedGames: 0,
    lastGameOf: {},
  }));

  return {
    /** The chances for the next game. */
    chances: async (): Promise<ChanceOf> => {
      const { finishedGames, lastGameOf } = await doc.get();
      const lastGames = new Map(Object.entries(lastGameOf));

      return (spotifyId) => {
        const lastGame = lastGames.get(spotifyId);

        if (lastGame === undefined) {
          return 1;
        }

        const gamesAgo = Math.max(1, finishedGames + 1 - lastGame);

        return BEST_CHANCE_OF_PLAYED * Math.min(1, gamesAgo / GAMES_TO_BEST_CHANCE) ** 2;
      };
    },
    /** For a Song that leaves the Deck of the current game before it becomes a Card. */
    addSong: async (spotifyId: string): Promise<void> => {
      await doc.update((history) => withSongs(history, [spotifyId]));
    },
    /** Adds the Songs to the current game and closes it. */
    finishGame: async (spotifyIds: readonly string[]): Promise<void> => {
      await doc.update((history) => ({
        ...withSongs(history, spotifyIds),
        finishedGames: history.finishedGames + 1,
      }));
    },
  };
};
