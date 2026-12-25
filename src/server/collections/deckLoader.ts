import type { Song } from '../../shared/collections';
import { deckIsEnough } from '../../shared/game';
import { removeFromDeck, takeLoaded } from '../game/cardsInPlay';
import { CardStillLoads } from '../game/deck';
import type { ChangeGame, GameDocument } from '../game/gameStore';
import { refuse } from '../game/refusal';
import type { Card, GameState } from '../game/state';
import { MusicError, type MusicBackend, type SpotifyTrack } from '../music/musicPlayer';
import { isComplete } from './buildDeck';

const LOOK_AHEAD = 2;
const MAX_SPOTIFY_FAILURES_IN_A_ROW = 2;
const MAX_BUILDS_OF_A_CARD = 3;
const MAX_READS_OF_EDITS = 3;

const toCard = ({ spotifyId, title, artist, year }: Song & { year: number }): Card => ({
  spotifyId,
  title,
  artist,
  year,
});

const withEditsOf = (songs: Song[], cards: Card[]): Card[] => {
  const bySpotifyId = new Map(songs.map((song) => [song.spotifyId, song]));

  return cards.map((card) => {
    const song = bySpotifyId.get(card.spotifyId);

    return {
      ...card,
      title: song?.title || card.title,
      artist: song?.artist || card.artist,
      year: song?.year ?? card.year,
    };
  });
};

const canLoadUpTo = (state: GameState, min: number): boolean =>
  state.phase === 'playing' && state.table.deck.length < min && state.table.upcoming.length > 0;

/**
 * A Song that Spotify cannot play leaves the Deck, so the rules only ever see complete Cards. A Song whose request
 * failed stays queued. A Song without a year in its Collection file gets the Spotify year.
 */
export const createDeckLoader = ({
  game,
  saveChange,
  cards,
  switchedOff,
  songData,
  afterUnplayable,
}: {
  game: GameDocument;
  saveChange: ChangeGame;
  cards: () => Promise<Song[]>;
  switchedOff: () => Promise<string[]>;
  songData: MusicBackend['track'];
  /** Runs when Spotify cannot play a Song, before the Song leaves the Deck. */
  afterUnplayable: (spotifyId: string) => Promise<void>;
}) => {
  let progress: { done: number; total: number } | null = null;
  let filling: Promise<'done' | 'stopped'> | undefined;
  let changeCount = 0;

  const loadCard = async (card: Song, songDataOf: MusicBackend['track']): Promise<Card | null> => {
    if (isComplete(card)) {
      return toCard(card);
    }

    const data = await songDataOf(card.spotifyId);

    if (!data) {
      await afterUnplayable(card.spotifyId);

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
    let deck: Song[] = [];
    let changeCountOfDeck: number | undefined;
    let builds = { spotifyId: '', count: 0 };
    let lastData: { spotifyId: string; data: SpotifyTrack | null } | undefined;

    const songDataOnce = async (spotifyId: string): Promise<SpotifyTrack | null> => {
      if (lastData?.spotifyId !== spotifyId) {
        lastData = { spotifyId, data: await songData(spotifyId) };
      }

      return lastData.data;
    };

    for (;;) {
      const state = await game.get();

      if (state.phase !== 'playing' || !canLoadUpTo(state, min)) {
        return 'done';
      }

      if (changeCountOfDeck !== changeCount) {
        changeCountOfDeck = changeCount;
        deck = await cards();
      }

      const { upcoming } = state.table;
      const song = deck.find(({ spotifyId }) => spotifyId === upcoming[0]);

      if (!song) {
        const idsInDeck = new Set(deck.map(({ spotifyId }) => spotifyId));
        const missing = upcoming.filter((spotifyId) => !idsInDeck.has(spotifyId));
        await saveChange((current) => removeFromDeck(current, missing));

        continue;
      }

      let loaded: Card | null = null;

      try {
        loaded = await loadCard(song, songDataOnce);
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
      builds = {
        spotifyId: song.spotifyId,
        count: builds.spotifyId === song.spotifyId ? builds.count + 1 : 1,
      };
      const isLastBuild = builds.count >= MAX_BUILDS_OF_A_CARD;

      await saveChange((current) => {
        const hasLatestEdits = changeCountOfDeck === changeCount;

        return hasLatestEdits || isLastBuild ? takeLoaded(current, song.spotifyId, loaded) : current;
      });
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
     * `spotify-failed`. The loaded Cards have the edits that the host saved while they loaded.
     */
    deal: async (deck: Song[]): Promise<{ cards: Card[]; upcoming: string[] }> => {
      if (deck.every(isComplete)) {
        return { cards: deck.map(toCard), upcoming: [] };
      }

      let loaded: Card[] = [];
      let queue = deck;
      let failures = 0;
      let readsOfEdits = 0;
      let changeCountOfEdits: number | undefined;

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
            if (changeCountOfEdits !== changeCount && readsOfEdits < MAX_READS_OF_EDITS) {
              readsOfEdits += 1;
              changeCountOfEdits = changeCount;
              loaded = withEditsOf(await cards(), loaded);

              continue;
            }

            return { cards: loaded, upcoming: queue.map(({ spotifyId }) => spotifyId) };
          }

          progress = { done: loaded.length, total };

          try {
            const card = await loadCard(queue[0], songData);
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
    /**
     * Gives a `changeGame` that loads the next Cards after each change without a wait for them. A change that draws a
     * Card that still loads saves nothing: it waits for the Card and runs again on the game of that moment, so it can
     * run many times. Refuses it with `spotify-failed` when Spotify keeps failing.
     */
    keepCardsReady:
      (changeGame: ChangeGame): ChangeGame =>
      async (change) => {
        const countedChange = (state: GameState): GameState => {
          changeCount += 1;

          return change(state);
        };

        let hasSpotifyFailed = false;

        for (;;) {
          try {
            const played = await changeGame(countedChange);

            if (canLoadUpTo(played.after, LOOK_AHEAD)) {
              fill(LOOK_AHEAD).catch((error: unknown) => console.error('[music-party] deck loading failed', error));
            }

            return played;
          } catch (error) {
            if (!(error instanceof CardStillLoads)) {
              throw error;
            }

            if (hasSpotifyFailed) {
              return refuse('spotify-failed');
            }

            hasSpotifyFailed = (await fill(1)) === 'stopped';
          }
        }
      },
    /** Resolves when no Card loads any more. */
    idle: async (): Promise<void> => {
      while (filling) {
        await filling;
      }
    },
  };
};
