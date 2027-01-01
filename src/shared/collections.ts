/** The CSV file name without `.csv` (`rock-classics.csv` -> `rock-classics`). */
export type CollectionCode = string;

export type CollectionInfo = { code: CollectionCode; name: string; color: string; icon: string };

/** Where a Song can play from. At least one is set. `file`: the path of the Song file in the collection file, with `/`. */
export type SongSources = { file?: string; spotifyId?: string };

/**
 * `year` is the year of the strongest row of the song in all collection files: a Confirmed year, then the earliest year.
 * An empty title or artist, or no year: the collection file does not have it, the tags of the Song file or Spotify give it in a
 * game.
 */
export type Song = {
  /** The Spotify id, else an id from the path of the Song file. */
  songId: string;
  sources: SongSources;
  title: string;
  artist: string;
  year: number | undefined;
  collections: CollectionCode[];
};

/**
 * `cards`: unique valid rows that are not switched off. `allYearsConfirmed`: each of these cards has a Confirmed year;
 * false with no cards. `skipped`: unusable rows. Only the TV gets these two. `broken`: the file cannot be parsed.
 */
export type CollectionStatus = CollectionInfo & {
  available: boolean;
  broken: boolean;
  cards: number;
  allYearsConfirmed?: boolean;
  skipped?: number;
};

/**
 * `deckSize` and `skipped` (only for the TV) count the picked collections. `isSpotifyNeeded`: a Song of the picked
 * collections that is not switched off has no Song file, so a game starts only with the Spotify login and a Speaker.
 */
export type CollectionPickStatus = {
  folderFound: boolean;
  collections: CollectionStatus[];
  picked: CollectionCode[];
  deckSize: number;
  isSpotifyNeeded: boolean;
  skipped?: number;
};
