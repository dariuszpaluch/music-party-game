import type { LoadedCollection } from '../collections/loadCollections';
import type { CollectionFileRow } from '../collections/songYear';
import { newGame, type Card, type GameState } from '../game/state';
import { endedTurn, newTurn } from '../game/turn';
import { card as gameCard, lobby, runningGame } from '../testing/gameFixtures';
import { buildSongsPage, listedRow, type SongListQuery } from './songsPage';

describe('listedRow', () => {
  const card = (songId: string, title = `Song ${songId}`): Card => ({
    songId,
    sources: { spotifyId: songId },
    title,
    artist: 'Band',
    year: 1980,
  });
  const linkOnly = (songId: string) => ({
    songId,
    sources: { spotifyId: songId },
    title: '',
    artist: '',
    year: undefined,
    yearStatus: undefined,
    proposedMusicBrainz: undefined,
    proposedAi: undefined,
  });
  const fullRow = (songId: string) => ({
    ...card(songId),
    yearStatus: undefined,
    proposedMusicBrainz: undefined,
    proposedAi: undefined,
  });
  const turn = newTurn('p', card('TURN'));
  const game = (step: 'placing' | 'revealed'): GameState => ({
    ...newGame(),
    phase: 'playing',
    players: [
      {
        id: 'p',
        name: 'P',
        color: '#000000',
        avatar: 'avatar-1',
        playerKey: 't',
        joinedAt: '',
        phone: true,
        tokens: 2,
        timeline: [card('START')],
        stats: { steals: 0, right: 0 },
      },
    ],
    table: {
      paused: false,
      turnSkip: [],
      collections: [],
      deck: [card('NEXT')],
      upcoming: ['LATER'],
      droppedCards: [card('GONE')],
      order: ['p'],
      turnIndex: 0,
      round: 1,
      target: 10,
      turn: step === 'placing' ? turn : endedTurn(turn, 'timeout'),
      tieBreak: null,
      lastTrade: null,
    },
  });

  it('lists a song with only a link once a screen has shown it, with the text and year of the game', () => {
    expect(listedRow(linkOnly('START'), game('placing'))).toEqual({
      songId: 'START',
      sources: { spotifyId: 'START' },
      title: 'Song START',
      artist: 'Band',
      year: 1980,
      yearStatus: undefined,
      proposedMusicBrainz: undefined,
      proposedAi: undefined,
    });
    expect(listedRow(linkOnly('TURN'), game('revealed'))?.title).toBe('Song TURN');
  });

  it('does not list a song with only a link before it was played, nor in the lobby', () => {
    expect(listedRow(linkOnly('NEXT'), game('placing'))).toBeUndefined();
    expect(listedRow(linkOnly('LATER'), game('placing'))).toBeUndefined();
    expect(listedRow(linkOnly('GONE'), game('placing'))).toBeUndefined();
    expect(listedRow(linkOnly('START'), newGame())).toBeUndefined();
  });

  it('never lists the song of the turn before its reveal, also from a full collection file', () => {
    expect(listedRow(linkOnly('TURN'), game('placing'))).toBeUndefined();
    expect(listedRow(fullRow('TURN'), game('placing'))).toBeUndefined();
    expect(listedRow(fullRow('TURN'), game('revealed'))).toEqual(fullRow('TURN'));
    expect(listedRow(fullRow('NEXT'), game('placing'))).toEqual(fullRow('NEXT'));
  });
});

describe('buildSongsPage', () => {
  const row = (songId: string, change: Partial<CollectionFileRow> = {}): CollectionFileRow => ({
    songId,
    sources: { spotifyId: songId },
    title: `Title ${songId}`,
    artist: `Artist ${songId}`,
    year: 1980,
    yearStatus: undefined,
    proposedMusicBrainz: undefined,
    proposedAi: undefined,
    ...change,
  });
  const collection = (code: string, rows: CollectionFileRow[], available = true): LoadedCollection => ({
    code,
    name: `Name ${code}`,
    color: '#FFD23F',
    icon: 'vinyl',
    available,
    broken: false,
    skipped: 0,
    rows,
  });

  const SUN = row('SUN', { title: 'Żółte Słońce', artist: 'Zespół', year: 1990 });
  const MOON = row('MOON', { title: 'Moon', artist: 'Kombi', year: 1970, yearStatus: 'to-confirm', proposedAi: 1969 });
  const STAR = row('STAR', { title: 'Star', artist: 'Kombi', year: 1980, yearStatus: 'confirmed' });
  const DAWN = row('DAWN', { title: 'Dawn', artist: 'ABBA', year: 1980, yearStatus: 'auto-confirmed' });
  const LINK = row('LINK', { title: '', artist: '', year: undefined });

  const CATALOG = {
    collections: [
      collection('rock', [SUN, MOON, STAR]),
      collection('pop', [{ ...STAR, title: 'Star (pop)' }, DAWN, LINK]),
      collection('gone', [], false),
    ],
    picked: ['rock'],
  };
  /** Of all Collections. */
  const TAB_COUNTS = { all: 4, on: 3, off: 1, confirmed: 2, unchecked: 1, unsure: 1 };
  const QUERY: SongListQuery = { q: '', collection: 'all', tab: 'all', limit: 50 };

  const page = (
    query: Partial<SongListQuery> = {},
    { state = newGame(), catalog = CATALOG }: { state?: GameState; catalog?: typeof CATALOG } = {},
  ) =>
    buildSongsPage({
      catalog,
      songsToCheck: new Set(['SUN', 'DAWN', 'LINK', 'ELSEWHERE']),
      switchedOff: ['STAR', 'ELSEWHERE'],
      state,
      query: { ...QUERY, ...query },
    });
  const idsOf = (...args: Parameters<typeof page>): string[] => page(...args).items.map(({ songId }) => songId);

  it('gives the rows, the counts and the Collections of the filter', () => {
    expect(page({ collection: 'pop' })).toEqual({
      items: [
        {
          songId: 'DAWN',
          title: 'Dawn',
          artist: 'ABBA',
          year: 1980,
          source: 'auto-confirmed',
          unsure: false,
          isChecked: true,
          collections: ['pop'],
          switchedOn: true,
        },
        {
          songId: 'STAR',
          title: 'Star (pop)',
          artist: 'Kombi',
          year: 1980,
          source: 'confirmed',
          unsure: false,
          isChecked: false,
          collections: ['pop'],
          switchedOn: false,
        },
      ],
      matchingIds: ['DAWN', 'STAR'],
      total: 2,
      tabCounts: { all: 2, on: 1, off: 1, confirmed: 2, unchecked: 0, unsure: 0 },
      toCheck: 2,
      picked: ['rock'],
      available: [
        { code: 'rock', name: 'Name rock' },
        { code: 'pop', name: 'Name pop' },
      ],
    });
  });

  it.each([
    { collection: 'picked', ids: ['MOON', 'STAR', 'SUN'] },
    { collection: 'all', ids: ['MOON', 'DAWN', 'STAR', 'SUN'] },
    { collection: 'pop', ids: ['DAWN', 'STAR'] },
    { collection: 'unknown', ids: [] },
  ])('orders the songs of "$collection" by year, then by title', ({ collection: filter, ids }) => {
    expect(idsOf({ collection: filter })).toEqual(ids);
  });

  it('gives an Unsure year the Proposed year that the game uses, and the year of the file next to it', () => {
    expect(page({ tab: 'unsure' }).items).toMatchObject([{ songId: 'MOON', year: 1969, collectionYear: 1970 }]);
  });

  it('gives a song of two Collections one row, with the text of the first one', () => {
    expect(page().items.find(({ songId }) => songId === 'STAR')).toMatchObject({
      title: 'Star',
      collections: ['rock', 'pop'],
    });
  });

  it.each([
    { tab: 'all', ids: ['MOON', 'DAWN', 'STAR', 'SUN'] },
    { tab: 'on', ids: ['MOON', 'DAWN', 'SUN'] },
    { tab: 'off', ids: ['STAR'] },
    { tab: 'confirmed', ids: ['DAWN', 'STAR'] },
    { tab: 'unchecked', ids: ['SUN'] },
    { tab: 'unsure', ids: ['MOON'] },
  ] as const)('shows the songs of the tab "$tab", and the other counts stay', ({ tab, ids }) => {
    expect(idsOf({ tab })).toEqual(ids);
    expect(page({ tab })).toMatchObject({ total: ids.length, tabCounts: TAB_COUNTS, toCheck: 3 });
  });

  it.each([
    { q: 'ZOLTE slonce', ids: ['SUN'] },
    { q: 'kombi', ids: ['MOON', 'STAR'] },
    { q: '1980 kombi', ids: ['STAR'] },
    { q: 'kombi abba', ids: [] },
  ])('finds every word of "$q" in the title, the artist or the year', ({ q, ids }) => {
    expect(idsOf({ q })).toEqual(ids);
    expect(page({ q })).toMatchObject({ total: ids.length, tabCounts: TAB_COUNTS, toCheck: 3 });
  });

  it('gives the first rows up to the limit, and the ids and the count of all of them', () => {
    expect(idsOf({ limit: 2 })).toEqual(['MOON', 'DAWN']);
    expect(page({ limit: 2 })).toMatchObject({
      matchingIds: ['MOON', 'DAWN', 'STAR', 'SUN'],
      total: 4,
      tabCounts: TAB_COUNTS,
    });
    expect(page({ limit: 1, q: 'kombi' }).matchingIds).toEqual(['MOON', 'STAR']);
  });

  it('gives the edited song also when the search, the tab or the limit leaves it out', () => {
    expect(page({ edited: 'SUN', q: 'kombi', tab: 'off', limit: 1 }).edited).toMatchObject({ songId: 'SUN' });
    expect(page({ edited: 'SUN', collection: 'pop' }).edited).toBeUndefined();
  });

  it('counts a song to check that the list does not show', () => {
    expect(idsOf()).not.toContain('LINK');
    expect(page({ collection: 'pop' }).toCheck).toBe(2);
  });

  it('hides the song in play from the rows, the edited song and the counts of the rows until its Reveal', () => {
    const [started, inPlay, next] = [gameCard(1, 1960), gameCard(2, 1970), gameCard(3, 1980)];
    const placing = runningGame(lobby('Kasia'), [started, inPlay, next]);
    const revealed: GameState = {
      ...placing,
      table: { ...placing.table, turn: endedTurn(placing.table.turn, 'timeout') },
    };
    const catalog = {
      ...CATALOG,
      collections: [
        collection(
          'rock',
          [started, inPlay, next].map((song) => row(song.songId, song)),
        ),
      ],
    };
    const query = { edited: inPlay.songId };

    expect(placing.table.turn.card).toEqual(inPlay);
    expect(idsOf(query, { state: placing, catalog })).toEqual(['song-1', 'song-3']);
    expect(page(query, { state: placing, catalog })).toMatchObject({
      edited: undefined,
      matchingIds: ['song-1', 'song-3'],
      total: 2,
      tabCounts: { all: 2 },
    });
    expect(idsOf(query, { state: revealed, catalog })).toEqual(['song-1', 'song-2', 'song-3']);
    expect(page(query, { state: revealed, catalog })).toMatchObject({
      edited: { songId: 'song-2' },
      total: 3,
      tabCounts: { all: 3 },
    });
  });
});
