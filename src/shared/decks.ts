/** The edition code: the CSV file name without `.csv` (`rock-classics.csv` -> `rock-classics`). */
export type EditionCode = string;

/**
 * How an edition looks in the lobby, from the `.json` file next to its CSV (`docs/party.md`).
 * `printed`: every CSV row has `year_source` `card`, so the year is the one printed on the card.
 */
export type EditionInfo = { code: EditionCode; name: string; color: string; icon: string; printed: boolean };

/**
 * One song of the deck. `year` is the printed year, the hand-fixed year, the MusicBrainz original year or the CSV year,
 * in that order. An empty title or artist, or no year: the deck file does not have it, Spotify gives it in a game.
 */
export type DeckCard = {
  trackId: string;
  title: string;
  artist: string;
  year: number | undefined;
  editions: EditionCode[];
};

/** One edition as the settings show it. `cards`: unique valid rows that are not switched off; `skipped`: unusable rows; `broken`: the file cannot be parsed. */
export type EditionStatus = EditionInfo & { available: boolean; broken: boolean; cards: number; skipped: number };

/** Answer of `GET /api/host/decks` and `POST /api/host/decks`. `deckSize` and `skipped` count the picked editions. */
export type DecksStatus = {
  folderFound: boolean;
  editions: EditionStatus[];
  picked: EditionCode[];
  deckSize: number;
  skipped: number;
};
