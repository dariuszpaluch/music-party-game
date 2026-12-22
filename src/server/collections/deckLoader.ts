import type { Song } from '../../shared/collections';
import type { ChangeGame, GameDocument } from '../game/gameStore';
import { refuse } from '../game/refusal';
import type { Card, GameState } from '../game/state';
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

const inGame = (state: GameState, spotifyId: string): boolean =>
  !!state.table &&
  [
    state.table.deck,
    state.table.droppedCards,
    [state.table.turn.card],
    ...state.players.map(({ timeline }) => timeline),
  ].some((cards) => cards.some((card) => card.spotifyId === spotifyId));

/** `card` null drops the song. Changes nothing when the queue moved on meanwhile (a restart, a new game). */
export const takeLoaded = (state: GameState, spotifyId: string, card: Card | null): GameState => {
  const table = state.table;

  if (state.phase !== 'playing' || table?.upcoming[0] !== spotifyId) {
    return state;
  }

  const add = card && !inGame(state, spotifyId) ? [card] : [];

  return { ...state, table: { ...table, deck: [...table.deck, ...add], upcoming: table.upcoming.slice(1) } };
};

/**
 * A card whose data cannot be fetched leaves the deck, so the rules only ever see complete cards. A song without a year
 * in its collection file gets the Spotify year.
 */
export const createDeckLoader = ({
  game,
  saveChange,
  cards,
  songData,
}: {
  game: GameDocument;
  saveChange: ChangeGame;
  cards: () => Promise<Song[]>;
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
    /** Refuses with `spotify-failed` when Spotify keeps failing. The cards after the loaded ones stay queued in `upcoming`. */
    prepare: async (deck: Song[], players: number): Promise<{ dealt: Card[]; upcoming: string[] }> => {
      if (deck.every(isComplete)) {
        return { dealt: deck.map(toCard), upcoming: [] };
      }

      const total = players + 1 + LOOK_AHEAD;
      const dealt: Card[] = [];
      let next = 0;
      let failures = 0;
      progress = { done: 0, total };

      try {
        while (next < deck.length && dealt.length < total) {
          const card = await loadCard(deck[next]).catch((error: unknown) => {
            if (!(error instanceof MusicError)) {
              throw error;
            }

            failures += 1;

            return failures >= MAX_SPOTIFY_FAILURES_IN_A_ROW ? refuse('spotify-failed') : undefined;
          });

          const requestFailed = card === undefined;

          if (requestFailed) {
            continue;
          }

          failures = 0;
          next += 1;

          if (card) {
            dealt.push(card);
          }

          progress = { done: dealt.length, total };
        }
      } finally {
        progress = null;
      }

      return { dealt, upcoming: deck.slice(next).map(({ spotifyId }) => spotifyId) };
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
