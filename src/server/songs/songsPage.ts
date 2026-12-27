import { z } from 'zod';

import {
  SONG_TABS,
  SONGS_PAGE_SIZE,
  type SongRow,
  type SongSource,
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
import { findGameYear, hasCheckResult, isUnsureYear, type CollectionFileRow } from '../collections/songYear';
import type { Card, GameState } from '../game/state';
import { plain } from '../text/normalize';

export const MAX_SONGS_LIMIT = 10_000;
export const spotifyIdText = z.string().regex(/^[A-Za-z0-9]{1,40}$/);

const shownCards = (state: GameState): Card[] => [
  ...state.players.flatMap(({ timeline }) => timeline),
  ...(state.phase !== 'lobby' && state.table.turn.step === 'revealed' ? [state.table.turn.card] : []),
];

/** Undefined leaves the row out: the TV shows the list, so the song of the turn stays out until its reveal. */
export const listedRow = (
  row: CollectionFileRow,
  state: GameState,
): (CollectionFileRow & { year: number }) | undefined => {
  if (
    state.phase === 'playing' &&
    state.table.turn.step !== 'revealed' &&
    state.table.turn.card.spotifyId === row.spotifyId
  ) {
    return undefined;
  }

  if (row.title && row.artist && row.year !== undefined) {
    return { ...row, year: row.year };
  }

  const shown = shownCards(state).find(({ spotifyId }) => spotifyId === row.spotifyId);

  return (
    shown && {
      ...row,
      title: row.title || shown.title,
      artist: row.artist || shown.artist,
      year: row.year ?? shown.year,
    }
  );
};

const sourceOf = (row: CollectionFileRow): SongSource => {
  if (row.yearStatus === 'confirmed' || row.yearStatus === 'auto-confirmed') {
    return row.yearStatus;
  }

  return row.year === undefined ? 'spotify' : 'csv';
};

type SongListInput = {
  /** The Spotify ids of the Switched-off songs. */
  switchedOff: readonly string[];
  state: GameState;
};

const listSongs = (collections: readonly LoadedCollection[], { switchedOff, state }: SongListInput): SongRow[] => {
  const switchedOffIds = new Set(switchedOff);
  const bySpotifyId = new Map<string, SongRow>();
  collections.forEach(({ code, rows }) =>
    rows.forEach((fileRow) => {
      const listed = listedRow(fileRow, state);

      if (!listed) {
        return;
      }

      const { spotifyId, title, artist } = listed;
      const year = findGameYear(listed) ?? listed.year;
      const song = bySpotifyId.get(spotifyId);

      if (song) {
        song.collections.push(code);

        return;
      }

      bySpotifyId.set(spotifyId, {
        spotifyId,
        title,
        artist,
        year,
        ...(year !== listed.year && { collectionYear: listed.year }),
        source: sourceOf(fileRow),
        unsure: isUnsureYear(fileRow),
        isChecked: hasCheckResult(fileRow),
        proposedMusicBrainz: fileRow.proposedMusicBrainz,
        proposedAi: fileRow.proposedAi,
        collections: [code],
        switchedOn: !switchedOffIds.has(spotifyId),
      });
    }),
  );

  return [...bySpotifyId.values()];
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

/** `q`: every word must be in the title, the artist or the year. `edited`: a Spotify id. `limit`: how many rows. */
export const songListQuerySchema = z.object({
  q: z.string().trim().max(100).default(''),
  collection: collectionFilterSchema.default('picked'),
  tab: z.enum(SONG_TABS).default('all'),
  edited: spotifyIdText.optional(),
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
  /** The Spotify ids of the songs that a Year check of all Collections would take now. */
  songsToCheck: ReadonlySet<string>;
  query: SongListQuery;
}): SongsPage => {
  const songs = listSongs(findFilteredCollections(catalog, collection), { switchedOff, state });
  const songsInTab = songs.filter((song) => isInTab(song, tab));
  const matching = findSongsWithWords(songsInTab, q).sort((a, b) => a.year - b.year || a.title.localeCompare(b.title));

  return {
    items: matching.slice(0, limit),
    matchingIds: matching.map(({ spotifyId }) => spotifyId),
    edited: songs.find(({ spotifyId }) => spotifyId === edited),
    total: matching.length,
    tabCounts: countTabs(songs),
    toCheck: [...findFilteredIds(catalog, collection)].filter((spotifyId) => songsToCheck.has(spotifyId)).length,
    picked: catalog.picked,
    available: catalog.collections.filter(({ available }) => available).map(({ code, name }) => ({ code, name })),
  };
};
