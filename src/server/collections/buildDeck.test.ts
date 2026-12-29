import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';

import { buildDeck } from './buildDeck';
import { loadCollections } from './loadCollections';

const FIXTURES = path.join(__dirname, 'fixtures');
const noShuffle = () => 0.999999;

describe('buildDeck', () => {
  it('merges the picked collections, keeps each song once and lets the first collection win', async () => {
    const { collections } = await loadCollections(FIXTURES);
    const { cards, skipped } = buildDeck(collections, ['fx-oldies', 'fx-mixed', 'fx-sunny'], noShuffle);
    const ids = cards.map((card) => card.songId).sort();
    expect(ids).toEqual([...new Set(ids)]);
    expect(ids).toHaveLength(13);
    const moon = cards.find((card) => card.songId === 'AAAAAAAAAAAAAAAAAAAAA2');
    expect(moon).toMatchObject({
      title: 'The Whole of the Moon - 2004 Remaster',
      year: 1985,
      collections: ['fx-oldies', 'fx-mixed'],
    });
    expect(skipped).toBe(4);
  });

  it('ignores the collections that are not picked', async () => {
    const { collections } = await loadCollections(FIXTURES);
    const { cards, skipped } = buildDeck(collections, ['fx-sunny'], noShuffle);
    expect(cards).toHaveLength(10);
    expect(skipped).toBe(0);
  });

  it('shuffles with the given random function (Fisher-Yates) and a new order for each call', async () => {
    const { collections } = await loadCollections(FIXTURES);
    const picked = ['fx-oldies', 'fx-mixed', 'fx-sunny'] as const;
    const kept = buildDeck(collections, [...picked], noShuffle).cards.map((c) => c.songId);
    const first = buildDeck(collections, [...picked], () => 0).cards.map((c) => c.songId);
    expect(first).not.toEqual(kept);
    expect([...first].sort()).toEqual([...kept].sort());
    const seen = new Set(
      Array.from({ length: 30 }, () =>
        buildDeck(collections, [...picked], Math.random)
          .cards.map((c) => c.songId)
          .join(),
      ),
    );
    expect(seen.size).toBeGreaterThan(1);
  });

  it('gives a Card the Proposed year of an Unsure year', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'deck-'));

    try {
      const head = 'artist,title,year,spotify,status,proposed_musicbrainz,proposed_ai';
      const link = 'https://open.spotify.com/track/A';
      writeFileSync(path.join(dir, 'a.csv'), `${head}\nBand,Song,2004,${link},to-confirm,1973,1980\n`);
      const { collections } = await loadCollections(dir);
      expect(buildDeck(collections, ['a']).cards).toMatchObject([{ songId: 'A', year: 1973 }]);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  it('leaves out the switched-off songs', async () => {
    const { collections } = await loadCollections(FIXTURES);
    const gone = 'AAAAAAAAAAAAAAAAAAAAA2';
    const all = buildDeck(collections, ['fx-oldies', 'fx-mixed'], noShuffle).cards;
    const { cards } = buildDeck(collections, ['fx-oldies', 'fx-mixed'], noShuffle, [gone]);

    expect(all.some((card) => card.songId === gone)).toBe(true);
    expect(cards.some((card) => card.songId === gone)).toBe(false);
    expect(cards).toHaveLength(all.length - 1);
  });

  it('brings the sources of a Song together from all files, also from the files that are not picked', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'song-sources-'));
    const songLink = 'https://open.spotify.com/track/T1';

    try {
      writeFileSync(path.join(dir, 'a-links.csv'), `artist,title,year,spotify\nA,B,1990,${songLink}\n`);
      writeFileSync(path.join(dir, 'b-files.csv'), `spotify,file\n${songLink},\n${songLink},rock/b.mp3\n`);
      writeFileSync(path.join(dir, 'c-files.csv'), `spotify,file\n${songLink},rock/c.mp3\n`);
      const { collections } = await loadCollections(dir, { hasSongFiles: true });

      const sourcesInDeck = (picked: string[]) => buildDeck(collections, picked).cards.map(({ sources }) => sources);
      const withB = { spotifyId: 'T1', file: 'rock/b.mp3' };
      expect(sourcesInDeck(['a-links', 'b-files', 'c-files'])).toEqual([withB]);
      expect(sourcesInDeck(['a-links'])).toEqual([withB]);
      expect(sourcesInDeck(['c-files'])).toEqual([{ spotifyId: 'T1', file: 'rock/c.mp3' }]);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  describe('years', () => {
    it('uses the year of the collection file', async () => {
      const { collections } = await loadCollections(FIXTURES);
      const { cards } = buildDeck(collections, ['fx-mixed'], noShuffle);

      expect(cards.find((c) => c.songId === 'BBBBBBBBBBBBBBBBBBBBB1')?.year).toBe(1984);
    });

    const link = (id: string): string => `https://open.spotify.com/track/${id}`;

    const yearInDeckOfFirstFile = async (first: string, ...others: string[]): Promise<number | undefined> => {
      const dir = mkdtempSync(path.join(tmpdir(), 'song-years-'));

      try {
        [first, ...others].forEach((rows, index) =>
          writeFileSync(path.join(dir, `file-${index}.csv`), `artist,title,year,spotify,status,year_source\n${rows}`),
        );
        const { collections } = await loadCollections(dir);

        return buildDeck(collections, ['file-0'], noShuffle).cards[0]?.year;
      } finally {
        rmSync(dir, { recursive: true });
      }
    };

    it('takes the earliest year of a song in all files, also in the files that are not picked', async () => {
      expect(await yearInDeckOfFirstFile(`A,B,1990,${link('T1')}\n`, `A,B,1984,${link('T1')}\n`)).toBe(1984);
      expect(await yearInDeckOfFirstFile(`A,B,1984,${link('T1')}\n`, `A,B,1990,${link('T1')}\n`)).toBe(1984);
    });

    it('takes a confirmed year before an earlier year without a status', async () => {
      expect(await yearInDeckOfFirstFile(`A,B,1984,${link('T1')}\n`, `A,B,1990,${link('T1')},confirmed\n`)).toBe(1990);
    });

    it.each([
      ['confirmed', 'auto-confirmed'],
      ['auto-confirmed', 'to-confirm'],
      ['to-confirm', ''],
    ])('takes a year with the status "%s" before an earlier year with the status "%s"', async (stronger, weaker) => {
      expect(
        await yearInDeckOfFirstFile(`A,B,1984,${link('T1')},${weaker}\n`, `A,B,1990,${link('T1')},${stronger}\n`),
      ).toBe(1990);
    });

    it('reads an unknown status as "not checked"', async () => {
      expect(await yearInDeckOfFirstFile(`A,B,1984,${link('T1')}\n`, `A,B,1990,${link('T1')},yes\n`)).toBe(1984);
    });

    it('takes the earliest of two confirmed years', async () => {
      expect(
        await yearInDeckOfFirstFile(
          `A,B,1995,${link('T1')},confirmed\n`,
          `A,B,1990,${link('T1')},confirmed\n`,
          `A,B,1980,${link('T1')}\n`,
        ),
      ).toBe(1990);
    });

    it('follows the same rule for a song repeated in one file', async () => {
      expect(await yearInDeckOfFirstFile(`A,B,1990,${link('T1')}\nA,B,1984,${link('T1')}\n`)).toBe(1984);
      expect(await yearInDeckOfFirstFile(`A,B,1984,${link('T1')}\nA,B,1990,${link('T1')},confirmed\n`)).toBe(1990);
    });

    it('takes the year of another file when a row has none, also when that row is confirmed', async () => {
      expect(await yearInDeckOfFirstFile(`A,B,,${link('T1')},confirmed\n`, `A,B,1984,${link('T1')}\n`)).toBe(1984);
    });

    it('ignores the year_source column', async () => {
      expect(await yearInDeckOfFirstFile(`A,B,1990,${link('T1')},,card\n`, `A,B,1984,${link('T1')},,spotify\n`)).toBe(
        1984,
      );
    });
  });
});
