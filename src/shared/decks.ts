// Deck types that both the server and the host screen read. Phones never get any of this.

/** The 12 Polish editions. The code is the `aaaeNNNN` prefix of the CSV file name; the order is the order of the list. */
export const EDITIONS = [
  { code: 'aaae0001', name: { pl: 'Original', en: 'Original' } },
  { code: 'aaae0002', name: { pl: 'Original 2nd edition', en: 'Original 2nd edition' } },
  { code: 'aaae0004', name: { pl: 'Summer Party', en: 'Summer Party' } },
  { code: 'aaae0008', name: { pl: 'Disco Polo', en: 'Disco Polo' } },
  { code: 'aaae0010', name: { pl: 'Rock', en: 'Rock' } },
  { code: 'aaae0017', name: { pl: 'Hip-Hop', en: 'Hip-Hop' } },
  { code: 'aaae0009', name: { pl: 'Soundtracks', en: 'Soundtracks' } },
  { code: 'aaae0012', name: { pl: 'Christmas', en: 'Christmas' } },
  { code: 'aaae0005', name: { pl: 'Bingo', en: 'Bingo' } },
  { code: 'aaae0016', name: { pl: 'Summer Party (5 języków)', en: 'Summer Party (5 languages)' } },
  { code: 'aaae0014', name: { pl: 'Soundtracks (5 języków)', en: 'Soundtracks (5 languages)' } },
  { code: 'aaae0015', name: { pl: 'Bingo (5 języków)', en: 'Bingo (5 languages)' } },
] as const;
export type EditionCode = (typeof EDITIONS)[number]['code'];

/** Editions with the year printed on the card (CSV `year_source` is `card`). All others have a Spotify year, which can be a remaster or compilation year. */
export const PRINTED_EDITIONS = ['aaae0001', 'aaae0004'] as const satisfies readonly EditionCode[];

/** Picked when the host has not chosen yet. */
export const DEFAULT_PICKED: EditionCode[] = ['aaae0001'];

/** One song of the deck. `year` is the printed year, the hand-fixed year, the MusicBrainz original year or the CSV year, in that order. */
export type DeckCard = { trackId: string; title: string; artist: string; year: number; editions: EditionCode[] };

/** One edition as the settings show it. `cards`: unique valid rows that are not switched off; `skipped`: unusable rows; `broken`: the file cannot be parsed. */
export type EditionStatus = { code: EditionCode; available: boolean; broken: boolean; cards: number; skipped: number };

/** Answer of `GET /api/host/decks` and `POST /api/host/decks`. `deckSize` and `skipped` count the picked editions. */
export type DecksStatus = {
  folderFound: boolean;
  editions: EditionStatus[];
  picked: EditionCode[];
  deckSize: number;
  skipped: number;
};
