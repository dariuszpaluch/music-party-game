import { parseCollectionRows } from './parseCsv';
import { findGameYear, mergeRepeats, type CollectionFileRow } from './songYear';

const HEAD = 'artist,title,year,spotify\n';
const link = (id: string) => `https://open.spotify.com/track/${id}`;

describe('mergeRepeats', () => {
  it('counts a song repeated in one file once', () => {
    const csv = `${HEAD}A,B,2000,${link('T1')}\nA,B,2000,${link('T1')}\n`;
    expect(mergeRepeats(parseCollectionRows(csv).rows)).toMatchObject([
      { songId: 'T1', title: 'B', artist: 'A', year: 2000 },
    ]);
  });
});

describe('findGameYear', () => {
  const row = (fields: Partial<CollectionFileRow>): CollectionFileRow => ({
    songId: 'T1',
    sources: { spotifyId: 'T1' },
    title: 'B',
    artist: 'A',
    year: 2004,
    yearStatus: 'to-confirm',
    proposedMusicBrainz: undefined,
    proposedAi: undefined,
    ...fields,
  });

  it.each<[string, Partial<CollectionFileRow>, number | undefined]>([
    ['MusicBrainz before AI', { proposedMusicBrainz: 1973, proposedAi: 1980 }, 1973],
    ['AI without a MusicBrainz year', { proposedAi: 1980 }, 1980],
    ['AI while MusicBrainz did not answer', { proposedMusicBrainz: 'pending', proposedAi: 1980 }, 1980],
    ['the file while only AI answered', { proposedMusicBrainz: 'pending', proposedAi: 'unknown' }, 2004],
    ['the file when AI does not know the year', { proposedAi: 'unknown' }, 2004],
    ['the file without a Proposed year', {}, 2004],
    ['the file for a year that the host chose', { yearStatus: 'confirmed', proposedMusicBrainz: 1973 }, 2004],
    ['the file for an auto-confirmed year', { yearStatus: 'auto-confirmed', proposedAi: 1980 }, 2004],
    ['the file for a song with no status', { yearStatus: undefined, proposedMusicBrainz: 1973 }, 2004],
    ['nothing when the file has no year', { year: undefined, proposedMusicBrainz: 1973 }, undefined],
  ])('takes %s', (_, fields, expected) => {
    expect(findGameYear(row(fields))).toBe(expected);
  });
});
