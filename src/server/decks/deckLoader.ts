// Spotify's Developer Terms do not allow keeping its data, so a deck file may hold only Spotify links: the game gets
// the card data just in time, and the clean-up deletes it after the game.
import type { DeckCard } from '../../shared/decks';
import type { YearEntry, YearsMap } from '../../shared/years';
import type { ChangeGame, GameDocument } from '../game/gameStore';
import type { Card, GameState } from '../game/state';
import type { MusicBackend } from '../music/musicPlayer';
import { assessYear, type Verdict } from '../years/assess';
import type { MusicBrainzClient } from '../years/musicBrainz';
import { isComplete } from './buildDeck';

/** Cards with data the deck keeps ready after the first turn card, so a draw seldom waits for Spotify. */
export const LOOK_AHEAD = 2;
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
  if (state.phase !== 'playing' || table?.upcoming[0] !== trackId) return state;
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
  let filling: Promise<void> | undefined;

  /** The original year by MusicBrainz, saved like a check result but without the Spotify year (`csvYear`). */
  const lookUpYear = async (trackId: string, title: string, artist: string, spotifyYear: number): Promise<number> => {
    // An unsure year from earlier in this game: no new look-up
    if ((await years.map())[trackId]) return spotifyYear;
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

  /** The file's text and year win; Spotify fills the rest. Null when Spotify has no data. */
  const loadCard = async (card: DeckCard): Promise<Card | null> => {
    if (isComplete(card)) return toCard(card);
    const data = await track(card.trackId);
    if (!data) return null;
    const title = card.title || data.title;
    const artist = card.artist || data.artist;
    const year = card.year ?? (await lookUpYear(card.trackId, title, artist, data.year));
    return { trackId: card.trackId, title, artist, year, spotify: true };
  };

  /** Loads queued tracks one at a time until the deck has `min` cards or the queue is empty. */
  const fillTo = async (min: number): Promise<void> => {
    for (;;) {
      const { phase, table } = await game.get();
      if (phase !== 'playing' || !table || table.deck.length >= min || !table.upcoming.length) return;
      const trackId = table.upcoming[0];
      // Switched off or no longer in the picked editions: dropped
      const card = (await cards()).find((deckCard) => deckCard.trackId === trackId);
      const loaded = card ? await loadCard(card) : null;
      await saveChange((state) => takeLoaded(state, trackId, loaded));
    }
  };

  /** One fill at a time; a caller that comes while one runs waits for it. */
  const fill = (min: number): Promise<void> => {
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
      if (deck.every(isComplete)) return { dealt: deck.map(toCard), upcoming: [] };
      const total = players + 1 + LOOK_AHEAD;
      const dealt: Card[] = [];
      let next = 0;
      progress = { done: 0, total };
      try {
        for (; next < deck.length && dealt.length < total; next += 1) {
          const card = await loadCard(deck[next]);
          if (card) dealt.push(card);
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
    refill: (): Promise<void> => fill(LOOK_AHEAD),
    /**
     * Before a change: waits while the deck is empty and a card is still queued, so a draw never meets an empty deck
     * that is only late (that would end the game).
     * shortcut: two draws at the same moment with one card left can still meet an empty deck; a lock around every
     * change would fix it if it shows up.
     */
    ready: async (): Promise<void> => {
      for (;;) {
        const { phase, table } = await game.get();
        if (phase !== 'playing' || !table || table.deck.length || !table.upcoming.length) return;
        await fill(1);
      }
    },
    /** Resolves when no background fill runs (tests that read the game between changes). */
    idle: async (): Promise<void> => {
      while (filling) await filling;
    },
    /** Deletes the data the game got from Spotify that outlives the game: the unsure years with a Spotify year. */
    forget: (): Promise<void> => years.forget(),
  };
};
