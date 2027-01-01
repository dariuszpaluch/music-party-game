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
export type ChanceOf = (songId: string) => number;

export type PlayHistory = ReturnType<typeof createPlayHistory>;

const withSongs = (history: History, songIds: readonly string[]): History => ({
  ...history,
  lastGameOf: {
    ...history.lastGameOf,
    ...Object.fromEntries(songIds.map((songId) => [songId, history.finishedGames + 1])),
  },
});

/** The last game of each Song, so a Song that was in a recent game has a lower chance in the next one. */
export const createPlayHistory = ({ store }: { store: Kv }) => {
  const doc = new KvDocument<History>(store, 'playHistory', {
    schema: historySchema,
    defaults: () => ({
      finishedGames: 0,
      lastGameOf: {},
    }),
  });

  return {
    /** The chances for the next game. */
    chances: async (): Promise<ChanceOf> => {
      const { finishedGames, lastGameOf } = await doc.get();
      const lastGames = new Map(Object.entries(lastGameOf));

      return (songId) => {
        const lastGame = lastGames.get(songId);

        if (lastGame === undefined) {
          return 1;
        }

        const gamesAgo = Math.max(1, finishedGames + 1 - lastGame);

        return BEST_CHANCE_OF_PLAYED * Math.min(1, gamesAgo / GAMES_TO_BEST_CHANCE) ** 2;
      };
    },
    /** For a Song that leaves the Deck of the current game before it becomes a Card. */
    addSong: async (songId: string): Promise<void> => {
      await doc.update((history) => withSongs(history, [songId]));
    },
    /** Adds the Songs to the current game and closes it. */
    finishGame: async (songIds: readonly string[]): Promise<void> => {
      await doc.update((history) => ({
        ...withSongs(history, songIds),
        finishedGames: history.finishedGames + 1,
      }));
    },
  };
};
