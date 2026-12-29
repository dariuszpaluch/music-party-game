import { z } from 'zod';

import {
  SONG_TABS,
  SONGS_PAGE_SIZE,
  type SongRow,
  type YearSource,
  type SongsPage,
  type SongTab,
} from '../../shared/songs';
import {
  collectionFilterSchema,
  findFilteredCollections,
  findFilteredIds,
  type PickedCollections,
} from '../collections/collectionFilter';
import type { LoadedCollection } from '../collections/loadCollections';
import {
  compareInListOrder,
  findGameYear,
  hasCheckResult,
  isUnsureYear,
  type CollectionFileRow,
} from '../collections/songYear';
import type { Card, GameState } from '../game/state';
import { plain } from '../text/normalize';

export const MAX_SONGS_LIMIT = 10_000;
export const songIdText = z.string().regex(/^[A-Za-z0-9]{1,40}$/);

const shownCards = (state: GameState): Card[] => [
  ...state.players.flatMap(({ timeline }) => timeline),
  ...(state.phase !== 'lobby' && state.table.turn.step === 'revealed' ? [state.table.turn.card] : []),
];

type ListedRow = CollectionFileRow & Pick<Card, 'isYearFromTags'> & { year: number };

/** Undefined leaves the row out: the TV shows the list, so the song of the turn stays out until its reveal. */
export const listedRow = (row: CollectionFileRow, state: GameState): ListedRow | undefined => {
  if (
    state.phase === 'playing' &&
    state.table.turn.step !== 'revealed' &&
    state.table.turn.card.songId === row.songId
  ) {
    return undefined;
  }

  if (row.title && row.artist && row.year !== undefined) {
    return { ...row, year: row.year };
  }

  const shown = shownCards(state).find(({ songId }) => songId === row.songId);

  return (
    shown && {
      ...row,
      title: row.title || shown.title,
      artist: row.artist || shown.artist,
      year: row.year ?? shown.year,
      isYearFromTags: row.year === undefined && shown.isYearFromTags,
    }
  );
};

const sourceOf = (row: CollectionFileRow, { isYearFromTags }: ListedRow): YearSource => {
  if (row.yearStatus === 'confirmed' || row.yearStatus === 'auto-confirmed') {
    return row.yearStatus;
  }

  if (row.year !== undefined) {
    return 'csv';
  }

  return isYearFromTags ? 'tags' : 'spotify';
};

type SongListInput = {
  /** The ids of the Switched-off songs. */
  switchedOff: readonly string[];
  state: GameState;
};

const listSongs = (collections: readonly LoadedCollection[], { switchedOff, state }: SongListInput): SongRow[] => {
  const switchedOffIds = new Set(switchedOff);
  const bySongId = new Map<string, SongRow>();
  collections.forEach(({ code, rows }) =>
    rows.forEach((fileRow) => {
      const listed = listedRow(fileRow, state);

      if (!listed) {
        return;
      }

      const { songId, title, artist } = listed;
      const year = findGameYear(listed) ?? listed.year;
      const song = bySongId.get(songId);

      if (song) {
        song.collections.push(code);

        return;
      }

      bySongId.set(songId, {
        songId,
        title,
        artist,
        year,
        ...(year !== listed.year && { collectionYear: listed.year }),
        source: sourceOf(fileRow, listed),
        unsure: isUnsureYear(fileRow),
        isChecked: hasCheckResult(fileRow),
        proposedMusicBrainz: fileRow.proposedMusicBrainz,
        proposedAi: fileRow.proposedAi,
        collections: [code],
        switchedOn: !switchedOffIds.has(songId),
      });
    }),
  );

  return [...bySongId.values()];
};

const hasConfirmedYear = ({ source }: SongRow): boolean => source === 'confirmed' || source === 'auto-confirmed';

const isInTab = (song: SongRow, tab: SongTab): boolean => {
  switch (tab) {
    case 'all':
      return true;
    case 'on':
      return song.switchedOn;
    case 'off':
      return !song.switchedOn;
    case 'confirmed':
      return hasConfirmedYear(song);
    case 'unchecked':
      return !hasConfirmedYear(song) && !song.unsure;
    case 'unsure':
      return song.unsure;
  }
};

const countTabs = (songs: readonly SongRow[]): SongsPage['tabCounts'] => {
  const countOf = (tab: SongTab): number => songs.filter((song) => isInTab(song, tab)).length;

  return {
    all: countOf('all'),
    on: countOf('on'),
    off: countOf('off'),
    confirmed: countOf('confirmed'),
    unchecked: countOf('unchecked'),
    unsure: countOf('unsure'),
  };
};

const findSongsWithWords = (songs: readonly SongRow[], search: string): SongRow[] => {
  const words = plain(search).split(/\s+/).filter(Boolean);

  return songs.filter(({ title, artist, year }) => {
    const text = plain(`${title} ${artist} ${year}`);

    return words.every((word) => text.includes(word));
  });
};

/** `q`: every word must be in the title, the artist or the year. `edited`: a Song id. `limit`: how many rows. */
export const songListQuerySchema = z.object({
  q: z.string().trim().max(100).default(''),
  collection: collectionFilterSchema.default('picked'),
  tab: z.enum(SONG_TABS).default('all'),
  edited: songIdText.optional(),
  limit: z.coerce.number().int().min(1).max(MAX_SONGS_LIMIT).default(SONGS_PAGE_SIZE),
});
export type SongListQuery = z.infer<typeof songListQuerySchema>;

/**
 * The rows come in the order of the year, then of the title. The Song in play is in no row and no count before its
 * Reveal, except in `toCheck`, which also counts the Songs that the list does not show.
 */
export const buildSongsPage = ({
  catalog,
  songsToCheck,
  switchedOff,
  state,
  query: { q, collection, tab, edited, limit },
}: SongListInput & {
  catalog: PickedCollections;
  /** The ids of the songs that a Year check of all Collections would take now. */
  songsToCheck: ReadonlySet<string>;
  query: SongListQuery;
}): SongsPage => {
  const songs = listSongs(findFilteredCollections(catalog, collection), { switchedOff, state });
  const songsInTab = songs.filter((song) => isInTab(song, tab));
  const matching = findSongsWithWords(songsInTab, q).sort(compareInListOrder);

  return {
    items: matching.slice(0, limit),
    matchingIds: matching.map(({ songId }) => songId),
    edited: songs.find(({ songId }) => songId === edited),
    total: matching.length,
    tabCounts: countTabs(songs),
    toCheck: [...findFilteredIds(catalog, collection)].filter((songId) => songsToCheck.has(songId)).length,
    picked: catalog.picked,
    available: catalog.collections.filter(({ available }) => available).map(({ code, name }) => ({ code, name })),
  };
};
