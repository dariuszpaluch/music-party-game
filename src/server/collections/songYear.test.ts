import { parseCollectionRows } from './parseCsv';
import { mergeRepeats } from './songYear';

const HEAD = 'artist,title,year,spotify\n';
const link = (id: string) => `https://open.spotify.com/track/${id}`;

describe('mergeRepeats', () => {
  it('counts a song repeated in one file once', () => {
    const csv = `${HEAD}A,B,2000,${link('T1')}\nA,B,2000,${link('T1')}\n`;
    expect(mergeRepeats(parseCollectionRows(csv).rows)).toMatchObject([
      { spotifyId: 'T1', title: 'B', artist: 'A', year: 2000 },
    ]);
  });
});
