/** The CSV file name without `.csv` (`rock-classics.csv` -> `rock-classics`). */
export type CollectionCode = string;

export type CollectionInfo = { code: CollectionCode; name: string; color: string; icon: string };

/** Where a Song can play from. At least one is set. `file`: the path of the Song file in the collection file, with `/`. */
export type SongSources = { file?: string; spotifyId?: string };

/**
 * `year` is the year of the strongest row of the song in all collection files: a Confirmed year, then the earliest year.
 * An empty title or artist, or no year: the collection file does not have it, Spotify gives it in a game.
 */
export type Song = {
  songId: string;
  title: string;
  artist: string;
  year: number | undefined;
  collections: CollectionCode[];
};

/** Today the id of every Song is its Spotify id. */
export const sourcesOf = ({ songId }: Pick<Song, 'songId'>): SongSources => ({ spotifyId: songId });

/**
 * `cards`: unique valid rows that are not switched off. `allYearsConfirmed`: each of these cards has a Confirmed year;
 * false with no cards. `skipped`: unusable rows. `broken`: the file cannot be parsed.
 */
export type CollectionStatus = CollectionInfo & {
  available: boolean;
  broken: boolean;
  cards: number;
  allYearsConfirmed: boolean;
  skipped: number;
};

/** `deckSize` and `skipped` count the picked collections. */
export type CollectionPickStatus = {
  folderFound: boolean;
  collections: CollectionStatus[];
  picked: CollectionCode[];
  deckSize: number;
  skipped: number;
};
