import type { Song } from '../../shared/collections';
import { deckIsEnough } from '../../shared/game';
import { isLoginLost } from '../../shared/music';
import { removeFromDeck, takeLoaded } from '../game/cardsInPlay';
import { CardStillLoads } from '../game/deck';
import type { ChangeGame, GameDocument } from '../game/gameStore';
import { refuse } from '../game/refusal';
import type { Card, GameState } from '../game/state';
import { MusicError, type MusicBackend, type SpotifyTrack } from '../music/musicPlayer';
import type { SongFileData } from '../music/songFiles';
import { isComplete } from './buildDeck';

const LOOK_AHEAD = 2;
const MAX_SPOTIFY_FAILURES_IN_A_ROW = 2;
const MAX_BUILDS_OF_A_CARD = 3;
const MAX_READS_OF_EDITS = 3;

const NEEDS_LOGIN = 'needs-login';

const toCard = ({ songId, sources, title, artist, year }: Song & { year: number }): Card => ({
  songId,
  sources,
  title,
  artist,
  year,
});

const withTags = (song: Song, tags: SongFileData | null): Song => ({
  ...song,
  title: song.title || (tags?.title ?? ''),
  artist: song.artist || (tags?.artist ?? ''),
  year: song.year ?? tags?.year,
});

const withEditsOf = (songs: Song[], cards: Card[]): Card[] => {
  const bySongId = new Map(songs.map((song) => [song.songId, song]));

  return cards.map((card) => {
    const song = bySongId.get(card.songId);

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
 * What the Collection file does not have comes from the tags of the Song file, then from Spotify. A Song that still has
 * no title, artist or year leaves the Deck, so the rules only ever see complete Cards. A Song whose Spotify request
 * failed stays queued, but without a Spotify login a Song with a file leaves the Deck: such a Song needs no login to start
 * a game. When too few Cards are left because of that, `deal` refuses with `not-connected`.
 */
export const createDeckLoader = ({
  game,
  saveChange,
  songs,
  switchedOff,
  songData,
  songFileData,
  afterUnplayable,
}: {
  game: GameDocument;
  saveChange: ChangeGame;
  /** The Songs that a game can have, whatever Collections are picked now: the Deck loses a queued Song that is not here. */
  songs: () => Promise<Song[]>;
  switchedOff: () => Promise<string[]>;
  songData: MusicBackend['track'];
  /** Null when the file or its tags cannot be read. */
  songFileData: (file: string) => Promise<SongFileData | null>;
  /** Runs when a Song has no data for a Card, before the Song leaves the Deck. Not when only the login is missing. */
  afterUnplayable: (songId: string) => Promise<void>;
}) => {
  let progress: { done: number; total: number } | null = null;
  let filling: Promise<'done' | 'stopped'> | undefined;
  let changeCount = 0;

  const loadCard = async (card: Song, songDataOf: MusicBackend['track']): Promise<Card | typeof NEEDS_LOGIN | null> => {
    if (isComplete(card)) {
      return toCard(card);
    }

    const { file, spotifyId } = card.sources;
    const tagged = withTags(card, file === undefined ? null : await songFileData(file));
    const yearMark = card.year === undefined && tagged.year !== undefined ? { isYearFromTags: true } : {};

    if (isComplete(tagged)) {
      return { ...toCard(tagged), ...yearMark };
    }

    const data =
      spotifyId === undefined
        ? null
        : await songDataOf(spotifyId).catch((error: unknown): typeof NEEDS_LOGIN => {
            if (file !== undefined && error instanceof MusicError && isLoginLost(error.code)) {
              return NEEDS_LOGIN;
            }

            throw error;
          });

    if (data === NEEDS_LOGIN) {
      return NEEDS_LOGIN;
    }

    if (!data) {
      await afterUnplayable(card.songId);

      return null;
    }

    return {
      songId: card.songId,
      sources: card.sources,
      title: tagged.title || data.title,
      artist: tagged.artist || data.artist,
      year: tagged.year ?? data.year,
      ...yearMark,
      spotify: true,
    };
  };

  const fillTo = async (min: number): Promise<'done' | 'stopped'> => {
    let failures = 0;
    let catalog: Song[] = [];
    let changeCountOfCatalog: number | undefined;
    let builds = { songId: '', count: 0 };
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

      if (changeCountOfCatalog !== changeCount) {
        changeCountOfCatalog = changeCount;
        catalog = await songs();
      }

      const { upcoming } = state.table;
      const song = catalog.find(({ songId }) => songId === upcoming[0]);

      if (!song) {
        const idsInCatalog = new Set(catalog.map(({ songId }) => songId));
        const missing = upcoming.filter((songId) => !idsInCatalog.has(songId));
        await saveChange((current) => removeFromDeck(current, missing));

        continue;
      }

      let loaded: Awaited<ReturnType<typeof loadCard>> = null;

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
        songId: song.songId,
        count: builds.songId === song.songId ? builds.count + 1 : 1,
      };
      const isLastBuild = builds.count >= MAX_BUILDS_OF_A_CARD;
      const card = loaded === NEEDS_LOGIN ? null : loaded;

      await saveChange((current) => {
        const hasLatestEdits = changeCountOfCatalog === changeCount;

        return hasLatestEdits || isLastBuild ? takeLoaded(current, song.songId, card) : current;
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
     * The start of a game for the players who are in the Lobby when the loading ends: the loaded Cards, and the ids of
     * the Songs that still load. Has too few Cards only when the Deck does; when a login would add Cards, it refuses with
     * `not-connected` instead. When Spotify keeps failing, it gives the loaded Cards if they are enough for the players
     * and the first Turn, else it refuses with `spotify-failed`. The loaded Cards have the edits that the host saved while
     * they loaded.
     */
    deal: async (deck: Song[]): Promise<{ cards: Card[]; upcoming: string[] }> => {
      if (deck.every(isComplete)) {
        return { cards: deck.map(toCard), upcoming: [] };
      }

      let loaded: Card[] = [];
      let queue = deck;
      let failures = 0;
      let isLoginMissing = false;
      let readsOfEdits = 0;
      let changeCountOfEdits: number | undefined;

      try {
        for (;;) {
          const removed = new Set(await switchedOff());
          loaded = loaded.filter(({ songId }) => !removed.has(songId));
          queue = queue.filter(({ songId }) => !removed.has(songId));

          const playerCount = (await game.get()).players.length;
          const total = playerCount + 1 + LOOK_AHEAD;
          const hasSpotifyFailed = failures >= MAX_SPOTIFY_FAILURES_IN_A_ROW;

          if (hasSpotifyFailed && !deckIsEnough(loaded.length, playerCount)) {
            return refuse('spotify-failed');
          }

          if (isLoginMissing && !queue.length && !deckIsEnough(loaded.length, playerCount)) {
            return refuse('not-connected');
          }

          if (hasSpotifyFailed || loaded.length >= total || !queue.length) {
            if (changeCountOfEdits !== changeCount && readsOfEdits < MAX_READS_OF_EDITS) {
              readsOfEdits += 1;
              changeCountOfEdits = changeCount;
              loaded = withEditsOf(await songs(), loaded);

              continue;
            }

            return { cards: loaded, upcoming: queue.map(({ songId }) => songId) };
          }

          progress = { done: loaded.length, total };

          try {
            const card = await loadCard(queue[0], songData);

            if (card === NEEDS_LOGIN) {
              isLoginMissing = true;
            } else if (card) {
              loaded = [...loaded, card];
            }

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
