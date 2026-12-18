/** The CSV file name without `.csv` (`rock-classics.csv` -> `rock-classics`). */
export type EditionCode = string;

/** `printed`: every CSV row has `year_source` `card`, so the year is the one printed on the card. */
export type EditionInfo = { code: EditionCode; name: string; color: string; icon: string; printed: boolean };

/**
 * `year` is the printed year, the hand-fixed year, the MusicBrainz original year or the CSV year, in that order.
 * An empty title or artist, or no year: the deck file does not have it, Spotify gives it in a game.
 */
export type DeckCard = {
  trackId: string;
  title: string;
  artist: string;
  year: number | undefined;
  editions: EditionCode[];
};

/** `cards`: unique valid rows that are not switched off. `skipped`: unusable rows. `broken`: the file cannot be parsed. */
export type EditionStatus = EditionInfo & { available: boolean; broken: boolean; cards: number; skipped: number };

/** `deckSize` and `skipped` count the picked editions. */
export type DecksStatus = {
  folderFound: boolean;
  editions: EditionStatus[];
  picked: EditionCode[];
  deckSize: number;
  skipped: number;
};
