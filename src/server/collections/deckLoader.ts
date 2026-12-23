import type { Song } from '../../shared/collections';
import { deckIsEnough } from '../../shared/game';
import { takeLoaded } from '../game/cardsInPlay';
import type { ChangeGame, GameDocument } from '../game/gameStore';
import { refuse } from '../game/refusal';
import type { Card } from '../game/state';
import { MusicError, type MusicBackend } from '../music/musicPlayer';
import { isComplete } from './buildDeck';

export const LOOK_AHEAD = 2;
const MAX_SPOTIFY_FAILURES_IN_A_ROW = 2;

const toCard = ({ spotifyId, title, artist, year }: Song & { year: number }): Card => ({
  spotifyId,
  title,
  artist,
  year,
});

/**
 * A card whose data cannot be fetched leaves the deck, so the rules only ever see complete cards. A song without a year
 * in its collection file gets the Spotify year.
 */
export const createDeckLoader = ({
  game,
  saveChange,
  cards,
  switchedOff,
  songData,
}: {
  game: GameDocument;
  saveChange: ChangeGame;
  cards: () => Promise<Song[]>;
  switchedOff: () => Promise<string[]>;
  songData: MusicBackend['track'];
}) => {
  let progress: { done: number; total: number } | null = null;
  let filling: Promise<'done' | 'stopped'> | undefined;

  const loadCard = async (card: Song): Promise<Card | null> => {
    if (isComplete(card)) {
      return toCard(card);
    }

    const data = await songData(card.spotifyId);

    if (!data) {
      return null;
    }

    return {
      spotifyId: card.spotifyId,
      title: card.title || data.title,
      artist: card.artist || data.artist,
      year: card.year ?? data.year,
      spotify: true,
    };
  };

  const fillTo = async (min: number): Promise<'done' | 'stopped'> => {
    let failures = 0;
    const deck = await cards();

    for (;;) {
      const { phase, table } = await game.get();

      if (phase !== 'playing' || !table || table.deck.length >= min || !table.upcoming.length) {
        return 'done';
      }

      const spotifyId = table.upcoming[0];
      const stillInDeck = deck.find((song) => song.spotifyId === spotifyId);
      let loaded: Card | null = null;

      try {
        loaded = stillInDeck ? await loadCard(stillInDeck) : null;
      } catch (error) {
        if (!(error instanceof MusicError)) {
          throw error;
        }

        failures += 1;

        if (failures >= MAX_SPOTIFY_FAILURES_IN_A_ROW) {
          return 'stopped';
        }

        continue;
      }

      failures = 0;
      await saveChange((state) => takeLoaded(state, spotifyId, loaded));
    }
  };

  const fill = (min: number): Promise<'done' | 'stopped'> => {
    filling ??= fillTo(min).finally(() => {
      filling = undefined;
    });

    return filling;
  };

  return {
    /**
     * The start of a game for the players who are in the Lobby when the loading ends: the loaded Cards, and the Spotify
     * ids of the Songs that still load. Has too few Cards only when the Deck does. When Spotify keeps failing, it
     * gives the loaded Cards if they are enough for the players and the first Turn, else it refuses with
     * `spotify-failed`.
     */
    deal: async (deck: Song[]): Promise<{ cards: Card[]; upcoming: string[] }> => {
      if (deck.every(isComplete)) {
        return { cards: deck.map(toCard), upcoming: [] };
      }

      let loaded: Card[] = [];
      let queue = deck;
      let failures = 0;

      try {
        for (;;) {
          const removed = new Set(await switchedOff());
          loaded = loaded.filter(({ spotifyId }) => !removed.has(spotifyId));
          queue = queue.filter(({ spotifyId }) => !removed.has(spotifyId));

          const playerCount = (await game.get()).players.length;
          const total = playerCount + 1 + LOOK_AHEAD;
          const hasSpotifyFailed = failures >= MAX_SPOTIFY_FAILURES_IN_A_ROW;

          if (hasSpotifyFailed && !deckIsEnough(loaded.length, playerCount)) {
            return refuse('spotify-failed');
          }

          if (hasSpotifyFailed || loaded.length >= total || !queue.length) {
            return { cards: loaded, upcoming: queue.map(({ spotifyId }) => spotifyId) };
          }

          progress = { done: loaded.length, total };

          try {
            const card = await loadCard(queue[0]);
            loaded = card ? [...loaded, card] : loaded;
            queue = queue.slice(1);
            failures = 0;
          } catch (error) {
            if (!(error instanceof MusicError)) {
              throw error;
            }

            failures += 1;
          }
        }
      } finally {
        progress = null;
      }
    },
    /** Null when no start is loading. */
    progress: () => progress,
    refill: async (): Promise<void> => void (await fill(LOOK_AHEAD)),
    /** Refuses the change with `spotify-failed` when Spotify keeps failing: the game stays as it is. */
    ready: async (): Promise<void> => {
      let stopped = false;

      for (;;) {
        const { phase, table } = await game.get();

        if (phase !== 'playing' || !table || table.deck.length || !table.upcoming.length) {
          return;
        }

        if (stopped) {
          return refuse('spotify-failed');
        }

        stopped = (await fill(1)) === 'stopped';
      }
    },
    idle: async (): Promise<void> => {
      while (filling) {
        await filling;
      }
    },
  };
};
