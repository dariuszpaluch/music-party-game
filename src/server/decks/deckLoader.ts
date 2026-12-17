// Spotify's Developer Terms do not allow keeping its data, so a deck file may hold only Spotify links: the game gets
// the card data just in time, and the clean-up deletes it after the game.
import type { DeckCard } from '../../shared/decks';
import type { YearEntry, YearsMap } from '../../shared/years';
import { refuse, type ChangeGame, type GameDocument } from '../game/gameStore';
import type { Card, GameState } from '../game/state';
import { MusicError, type MusicBackend } from '../music/musicPlayer';
import { assessYear, type Verdict } from '../years/assess';
import type { MusicBrainzClient } from '../years/musicBrainz';
import { isComplete } from './buildDeck';

/** Cards with data the deck keeps ready after the first turn card, so a draw seldom waits for Spotify. */
export const LOOK_AHEAD = 2;
/** Failed Spotify requests in a row (not "cannot play") after which a fill gives up until the next change. */
const MAX_FAILURES = 2;
/** How long a card waits for MusicBrainz (it often answers 503); later, the card keeps the Spotify year. */
const LOOKUP_WAIT_MS = 4_000;

type Years = {
  map: () => Promise<YearsMap>;
  save: (trackId: string, decide: (entry: YearEntry | undefined) => YearEntry | undefined) => Promise<unknown>;
  forget: () => Promise<void>;
};

/** Rejects when `promise` takes longer than `ms`; the timer never keeps the process alive. */
const within = <T>(promise: Promise<T>, ms: number): Promise<T> => {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('late')), ms);
  });

  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
};

const toCard = ({ trackId, title, artist, year }: DeckCard & { year: number }): Card => ({
  trackId,
  title,
  artist,
  year,
});

const inGame = (state: GameState, trackId: string): boolean =>
  !!state.table &&
  [
    state.table.deck,
    state.table.discard,
    [state.table.turn.card],
    ...state.players.map(({ timeline }) => timeline),
  ].some((cards) => cards.some((card) => card.trackId === trackId));

/**
 * Moves the first queued track into the deck, with its loaded card, or drops it (null: no data). Changes nothing when
 * the queue moved on meanwhile (a restart, a new game). A track already in the game is not added twice.
 */
export const takeLoaded = (state: GameState, trackId: string, card: Card | null): GameState => {
  const table = state.table;

  if (state.phase !== 'playing' || table?.upcoming[0] !== trackId) {
    return state;
  }

  const add = card && !inGame(state, trackId) ? [card] : [];

  return { ...state, table: { ...table, deck: [...table.deck, ...add], upcoming: table.upcoming.slice(1) } };
};

/**
 * The look-ahead around the pure rules: before the start it loads the cards the start deals, during the game it keeps
 * `LOOK_AHEAD` cards ready, and it makes a change wait while the deck is empty but a card is still loading. A card
 * whose data cannot be fetched leaves the deck, so the rules only ever see complete cards.
 */
export const createDeckLoader = ({
  game,
  saveChange,
  cards,
  track,
  musicBrainz,
  years,
  lookupWaitMs = LOOKUP_WAIT_MS,
}: {
  game: GameDocument;
  /** Writes the game without the clock step: the deck is in no clock and no view. */
  saveChange: ChangeGame;
  /** The current deck of the picked editions, with edits, years and switched-off songs applied. */
  cards: () => Promise<DeckCard[]>;
  track: MusicBackend['track'];
  musicBrainz: MusicBrainzClient;
  years: Years;
  lookupWaitMs?: number;
}) => {
  let progress: { done: number; total: number } | null = null;
  let filling: Promise<'done' | 'stopped'> | undefined;

  /** The original year by MusicBrainz, saved like a check result but without the Spotify year (`csvYear`). */
  const lookUpYear = async (trackId: string, title: string, artist: string, spotifyYear: number): Promise<number> => {
    // An unsure year from earlier in this game: no new look-up
    if ((await years.map())[trackId]) {
      return spotifyYear;
    }

    const verdict: Verdict = await within(
      musicBrainz.searchRecordings(title, artist, { retry: false }),
      lookupWaitMs,
    ).then(
      (hits) => assessYear({ title, artist }, spotifyYear, hits),
      () => ({ status: 'unsure', year: spotifyYear, reason: 'lookup-failed' }),
    );
    await years.save(trackId, (entry) => (entry ? undefined : verdict));

    return verdict.status === 'ok' ? verdict.year : spotifyYear;
  };

  /**
   * The file's text and year win; Spotify fills the rest. Null when Spotify cannot play the track (a failed request
   * throws: it is no verdict on the track).
   */
  const loadCard = async (card: DeckCard): Promise<Card | null> => {
    if (isComplete(card)) {
      return toCard(card);
    }

    const data = await track(card.trackId);

    if (!data) {
      return null;
    }

    const title = card.title || data.title;
    const artist = card.artist || data.artist;
    const year = card.year ?? (await lookUpYear(card.trackId, title, artist, data.year));

    return { trackId: card.trackId, title, artist, year, spotify: true };
  };

  /**
   * Loads queued tracks one at a time until the deck has `min` cards or the queue is empty. A failed request keeps the
   * track queued; after `MAX_FAILURES` in a row the fill stops ('stopped') and the queue stays as it is.
   */
  const fillTo = async (min: number): Promise<'done' | 'stopped'> => {
    let failures = 0;
    // shortcut: the deck is read once per fill (it parses every CSV file), so a song switched off while a fill runs can
    // still load once; the next fill drops it
    const deck = await cards();

    for (;;) {
      const { phase, table } = await game.get();

      if (phase !== 'playing' || !table || table.deck.length >= min || !table.upcoming.length) {
        return 'done';
      }

      const trackId = table.upcoming[0];
      // Switched off or no longer in the picked editions: dropped
      const card = deck.find((deckCard) => deckCard.trackId === trackId);
      let loaded: Card | null = null;

      try {
        loaded = card ? await loadCard(card) : null;
      } catch (error) {
        if (!(error instanceof MusicError)) {
          throw error;
        }

        failures += 1;

        if (failures >= MAX_FAILURES) {
          return 'stopped';
        }

        continue;
      }

      failures = 0;
      await saveChange((state) => takeLoaded(state, trackId, loaded));
    }
  };

  /** One fill at a time; a caller that comes while one runs waits for it. */
  const fill = (min: number): Promise<'done' | 'stopped'> => {
    filling ??= fillTo(min).finally(() => {
      filling = undefined;
    });

    return filling;
  };

  return {
    /**
     * Before the start: the cards the start deals (one per player and the first turn card) and `LOOK_AHEAD` more get
     * their data, in the deck order; the rest stays queued. A deck of complete cards is dealt as it is.
     */
    prepare: async (deck: DeckCard[], players: number): Promise<{ dealt: Card[]; upcoming: string[] }> => {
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

            return failures >= MAX_FAILURES ? refuse('spotify-failed') : undefined;
          });

          // A failed request: the same card again
          if (card === undefined) {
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

      return { dealt, upcoming: deck.slice(next).map(({ trackId }) => trackId) };
    },
    /** Loading cards before the start: how many of how many. Null when no start is loading. */
    progress: () => progress,
    /** After a draw: fills the deck up to `LOOK_AHEAD` again. */
    refill: async (): Promise<void> => void (await fill(LOOK_AHEAD)),
    /**
     * Before a change: waits while the deck is empty and a card is still queued, so a draw never meets an empty deck
     * that is only late (that would end the game). When Spotify keeps failing it waits for one stopped fill only,
     * then refuses the change with `spotify-failed`: the game stays as it is, and the host can try again.
     * shortcut: two draws at the same moment with one card left can still meet an empty deck; a lock around every
     * change would fix it if it shows up.
     */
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
    /** Resolves when no background fill runs (tests that read the game between changes). */
    idle: async (): Promise<void> => {
      while (filling) {
        await filling;
      }
    },
    /** Deletes the data the game got from Spotify that outlives the game: the unsure years with a Spotify year. */
    forget: (): Promise<void> => years.forget(),
  };
};
