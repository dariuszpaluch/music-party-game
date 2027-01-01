import { mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';

import type { Song } from '../../shared/collections';
import { shuffle } from '../../shared/shuffle';
import { KvStore } from '../core';
import { editCard } from '../game/cardsInPlay';
import { createChangeGame, createGameDocument, type ChangeGame, type GameDocument } from '../game/gameStore';
import { setPaused } from '../game/hostActions';
import { joinLobby } from '../game/lobby';
import { next } from '../game/nextTurn';
import { Refusal, refuse } from '../game/refusal';
import { start } from '../game/startGame';
import { newGame, type Card, type GameState, type LobbyGame, type PlayingGame, type StartedGame } from '../game/state';
import { playingGame } from '../game/table';
import { newTurn, endedTurn } from '../game/turn';
import { createFakeMusic, fakeTrack, type FakeMusic } from '../music/fakeMusic';
import { MusicError, type SpotifyTrack } from '../music/musicPlayer';
import type { SongFileData } from '../music/songFiles';
import { createHub } from '../realtime/hub';
import { startedGame } from '../testing/gameFixtures';
import { LINK_ONLY_GUESTS, LINK_ONLY_IDS, startLinkOnlyApp } from '../testing/linkOnlyApp';
import { errorOf, type TestParty } from '../testing/testParty';
import { createDeckLoader } from './deckLoader';

const linkOnly = (songId: string): Song => ({
  songId,
  sources: { spotifyId: songId },
  title: '',
  artist: '',
  year: undefined,
  collections: ['x'],
});
const full = (songId: string, year: number): Song => ({
  songId,
  sources: { spotifyId: songId },
  title: `Title ${songId}`,
  artist: `Artist ${songId}`,
  year,
  collections: ['x'],
});
const spotify = (songId: string): SpotifyTrack => ({
  title: `Song ${songId}`,
  artist: `Band ${songId}`,
  year: 1990,
});

const join = (state: GameState, name: string): GameState => {
  const joined = joinLobby(state, { name, id: name, playerKey: name, joinedAt: '2026-12-23T18:00:00.000Z' });

  if (!joined.ok) {
    throw new Error(joined.error);
  }

  return joined.state;
};

const lobby = (...names: string[]): GameState => names.reduce<GameState>(join, newGame());
const playing = (deck: Card[], upcoming: string[]): PlayingGame => ({
  ...newGame(),
  phase: 'playing',
  table: {
    paused: false,
    turnSkip: [],
    collections: ['x'],
    deck,
    upcoming,
    droppedCards: [],
    order: [],
    turnIndex: 0,
    round: 1,
    target: 10,
    turn: newTurn('p1', { songId: 'TURN', sources: { spotifyId: 'TURN' }, title: 't', artist: 'a', year: 2000 }),
    tieBreak: null,
    lastTrade: null,
  },
});

const card = (songId: string): Card => ({
  songId,
  sources: { spotifyId: songId },
  title: 't',
  artist: 'a',
  year: 2000,
});

const revealed = (state: PlayingGame): PlayingGame => ({
  ...state,
  table: { ...state.table, order: ['p1'], turn: endedTurn(state.table.turn, 'timeout') },
});

describe('deck loader', () => {
  let store: KvStore;
  let game: GameDocument;
  let asked: string[];
  let failing: Set<string>;
  let outage: Map<string, number>;
  let isLoggedIn: boolean;
  let deck: Song[];
  let deckReads: number;
  let switchedOff: string[];
  let unplayable: string[];
  let tags: Record<string, SongFileData | null>;
  let whileLoading: Record<string, () => Promise<unknown>>;
  let whileReading: Record<number, () => Promise<unknown>>;

  const setUp = () => {
    const saveChange = createChangeGame(game, createHub());
    const loader = createDeckLoader({
      game,
      saveChange,
      songs: async () => {
        deckReads += 1;
        const read = deck;
        await whileReading[deckReads]?.();

        return read;
      },
      switchedOff: async () => switchedOff,
      songData: async (spotifyId) => {
        asked.push(spotifyId);
        await whileLoading[spotifyId]?.();

        if (!isLoggedIn) {
          throw new MusicError('token-invalid');
        }

        const left = outage.get(spotifyId) ?? 0;

        if (left) {
          outage.set(spotifyId, left - 1);

          throw new MusicError('failed');
        }

        return failing.has(spotifyId) ? null : spotify(spotifyId);
      },
      songFileData: async (file) => tags[file] ?? null,
      afterUnplayable: async (songId) => void unplayable.push(songId),
    });

    return {
      loader,
      changeGame: loader.keepCardsReady(saveChange),
    };
  };

  const unchanged = (state: GameState): GameState => state;
  const paused = (state: GameState): GameState => setPaused(state, true);
  const goOn = (state: GameState): StartedGame => next(playingGame(state));
  const idsIn = (cards: Card[]): string[] => cards.map(({ songId }) => songId);

  beforeEach(() => {
    store = new KvStore(':memory:');
    game = createGameDocument(store);
    asked = [];
    failing = new Set();
    outage = new Map();
    isLoggedIn = true;
    deck = [];
    deckReads = 0;
    switchedOff = [];
    unplayable = [];
    tags = {};
    whileLoading = {};
    whileReading = {};
  });
  afterEach(() => store.close());

  it('deals a deck of complete cards as it is, with no Spotify call', async () => {
    const { loader } = setUp();
    await game.set(lobby('Kasia', 'Ola'));
    deck = [full('A', 1970), full('B', 1980), full('C', 1990)];
    expect(await loader.deal(deck)).toEqual({
      cards: [
        { songId: 'A', sources: { spotifyId: 'A' }, title: 'Title A', artist: 'Artist A', year: 1970 },
        { songId: 'B', sources: { spotifyId: 'B' }, title: 'Title B', artist: 'Artist B', year: 1980 },
        { songId: 'C', sources: { spotifyId: 'C' }, title: 'Title C', artist: 'Artist C', year: 1990 },
      ],
      upcoming: [],
    });
    expect(asked).toEqual([]);
  });

  it('gets the data of one start card per player, the first turn card and 2 cards ahead, in the deck order', async () => {
    const { loader } = setUp();
    await game.set(lobby('Kasia', 'Ola'));
    const { cards, upcoming } = await loader.deal(['A', 'B', 'C', 'D', 'E', 'F', 'G'].map(linkOnly));
    expect(cards.map(({ songId }) => songId)).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(upcoming).toEqual(['F', 'G']);
    expect(asked).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(cards[0]).toEqual({
      songId: 'A',
      sources: { spotifyId: 'A' },
      title: 'Song A',
      artist: 'Band A',
      year: 1990,
      spotify: true,
    });
    expect(loader.progress()).toBeNull();
  });

  describe('without the Spotify login', () => {
    const withFile = (songId: string): Song => ({
      ...linkOnly(songId),
      sources: { file: `${songId}.mp3`, spotifyId: songId },
    });

    beforeEach(async () => {
      isLoggedIn = false;
      await game.set(lobby('Kasia'));
    });

    it('leaves out a Song that needs the login for its data, but not as an unplayable one', async () => {
      const { loader } = setUp();
      const { cards } = await loader.deal([withFile('A'), full('B', 1980), full('C', 1990)]);

      expect(idsIn(cards)).toEqual(['B', 'C']);
      expect(unplayable).toEqual([]);
    });

    it('asks for the login when too few Cards are left because of it', async () => {
      const { loader } = setUp();

      await expect(loader.deal([withFile('A'), full('B', 1980)])).rejects.toEqual(new Refusal('not-connected'));
    });

    it('does not ask for the login when the Songs that left the Deck have no link', async () => {
      const { loader } = setUp();
      const onlyFile = { ...linkOnly('A'), sources: { file: 'A.mp3' } };

      expect(idsIn((await loader.deal([onlyFile, full('B', 1980)])).cards)).toEqual(['B']);
      expect(unplayable).toEqual(['A']);
    });
  });

  it('asks Spotify for the data with the Spotify id, and never for a Song that has only a file', async () => {
    const { loader } = setUp();
    const onlyFile = { ...linkOnly('file1'), sources: { file: 'rock/a.mp3' } };
    const completeFile = { ...full('file2', 1980), sources: { file: 'rock/b.mp3' } };
    const both = { ...linkOnly('A'), sources: { file: 'rock/c.mp3', spotifyId: 'A' } };
    await game.set(lobby('Kasia'));
    const { cards } = await loader.deal([onlyFile, completeFile, both]);
    expect(asked).toEqual(['A']);
    expect(unplayable).toEqual(['file1']);
    expect(cards.map(({ songId, sources }) => ({ songId, sources }))).toEqual([
      { songId: 'file2', sources: { file: 'rock/b.mp3' } },
      { songId: 'A', sources: { file: 'rock/c.mp3', spotifyId: 'A' } },
    ]);
  });

  describe('a Song with a file', () => {
    const TAGS: SongFileData = { title: 'Tag title', artist: 'Tag artist', year: 1984 };
    const withFile = (song: Song): Song => ({ ...song, sources: { ...song.sources, file: 'rock/a.mp3' } });
    const onlyFile: Song = { ...linkOnly('file1'), sources: { file: 'rock/a.mp3' } };

    const dealt = async (song: Song): Promise<Card | undefined> => {
      const { loader } = setUp();
      await game.set(lobby('Kasia'));

      return (await loader.deal([song])).cards[0];
    };

    it.each([
      ['with a link', withFile(linkOnly('A'))],
      ['without a link', onlyFile],
    ])('gets its data from full tags with no Spotify call, %s', async (_name, song) => {
      tags = { 'rock/a.mp3': TAGS };
      const { songId, sources } = song;
      expect(await dealt(song)).toEqual({ songId, sources, ...TAGS, isYearFromTags: true });
      expect(asked).toEqual([]);
      expect(unplayable).toEqual([]);
    });

    it('takes the CSV before the tags, and marks no year of the CSV as a year from the tags', async () => {
      tags = { 'rock/a.mp3': TAGS };
      const song = withFile({ ...linkOnly('A'), title: 'CSV title', year: 1975 });
      const { songId, sources } = song;
      expect(await dealt(song)).toEqual({ songId, sources, title: 'CSV title', artist: 'Tag artist', year: 1975 });
      expect(asked).toEqual([]);
    });

    it('takes only what the tags do not have from Spotify, and marks the Card as Spotify data', async () => {
      tags = { 'rock/a.mp3': { title: 'Tag title', artist: 'Tag artist' } };
      const song = withFile(linkOnly('A'));
      const { songId, sources } = song;
      const texts = { title: 'Tag title', artist: 'Tag artist' };
      expect(await dealt(song)).toEqual({ songId, sources, ...texts, year: 1990, spotify: true });
      tags = { 'rock/a.mp3': { year: 1984 } };
      expect(await dealt(song)).toEqual({
        songId,
        sources,
        title: 'Song A',
        artist: 'Band A',
        year: 1984,
        isYearFromTags: true,
        spotify: true,
      });
      expect(asked).toEqual(['A', 'A']);
    });

    it('gets its data from Spotify when the file or its tags cannot be read', async () => {
      expect(await dealt(withFile(linkOnly('A')))).toMatchObject({ ...spotify('A'), spotify: true });
    });

    it.each(['title', 'artist', 'year'] as const)(
      'leaves the Deck when it has no link and the tags have no %s',
      async (field) => {
        tags = { 'rock/a.mp3': { ...TAGS, [field]: undefined } };
        expect(await dealt(onlyFile)).toBeUndefined();
        expect(unplayable).toEqual(['file1']);
        expect(asked).toEqual([]);
      },
    );

    it('stays queued when the tags have no year and the Spotify request failed', async () => {
      const { loader, changeGame } = setUp();
      tags = { 'rock/a.mp3': { title: 'Tag title', artist: 'Tag artist' } };
      outage.set('A', 2);
      deck = [withFile(linkOnly('A'))];
      await game.set(playing([], ['A']));
      await changeGame(unchanged);
      await loader.idle();
      expect(startedGame(await game.get()).table).toMatchObject({ deck: [], upcoming: ['A'] });
      await changeGame(unchanged);
      await loader.idle();
      expect(startedGame(await game.get()).table).toMatchObject({
        deck: [{ songId: 'A', title: 'Tag title', year: 1990 }],
        upcoming: [],
      });
    });
  });

  it('drops a card whose fetch fails, and the next card takes its place', async () => {
    const { loader } = setUp();
    failing.add('B');
    await game.set(lobby('Kasia', 'Ola'));
    const { cards, upcoming } = await loader.deal(['A', 'B', 'C', 'D', 'E', 'F'].map(linkOnly));
    expect(cards.map(({ songId }) => songId)).toEqual(['A', 'C', 'D', 'E', 'F']);
    expect(upcoming).toEqual([]);
    expect(unplayable).toEqual(['B']);
  });

  it('clears the progress and lets the next start through when a fetch throws', async () => {
    const loader = createDeckLoader({
      game,
      saveChange: createChangeGame(game, createHub()),
      songs: async () => deck,
      switchedOff: async () => [],
      songData: async () => {
        throw new Error('boom');
      },
      songFileData: async () => null,
      afterUnplayable: async () => undefined,
    });
    await game.set(lobby('Kasia'));
    await expect(loader.deal([linkOnly('A')])).rejects.toThrow('boom');
    expect(loader.progress()).toBeNull();
  });

  it('keeps the text and year of the file and asks Spotify only for what is missing', async () => {
    const { loader } = setUp();
    const partial: Song = {
      songId: 'A',
      sources: { spotifyId: 'A' },
      title: 'My title',
      artist: '',
      year: 1975,
      collections: ['x'],
    };
    await game.set(lobby('Kasia'));
    const { cards } = await loader.deal([partial, full('B', 1980)]);
    expect(cards).toEqual([
      { songId: 'A', sources: { spotifyId: 'A' }, title: 'My title', artist: 'Band A', year: 1975, spotify: true },
      { songId: 'B', sources: { spotifyId: 'B' }, title: 'Title B', artist: 'Artist B', year: 1980 },
    ]);
  });

  it('gives a song without a year in its file the Spotify year', async () => {
    const { loader } = setUp();
    await game.set(lobby('Kasia'));
    const { cards } = await loader.deal([linkOnly('A'), linkOnly('B')]);
    expect(cards.map(({ year }) => year)).toEqual([1990, 1990]);
  });

  it('gives a guest who joins while the Cards load a Starting card, and the first Turn a Card', async () => {
    const { loader } = setUp();
    await game.set(lobby('Kasia'));

    let progress: unknown;

    whileLoading.D = () =>
      game
        .update((state) => ['Ola', 'Jan', 'Ewa', 'Adam'].reduce(join, state))
        .then(() => (progress = loader.progress()));

    const { cards, upcoming } = await loader.deal(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'].map(linkOnly));
    const { players, table } = start(await game.get(), { cards, upcoming, collections: ['x'], random: () => 0 });

    expect(progress).toEqual({ done: 3, total: 4 });
    expect(players.map(({ name, timeline }) => [name, timeline.length])).toEqual(
      ['Kasia', 'Ola', 'Jan', 'Ewa', 'Adam'].map((name) => [name, 1]),
    );
    expect(table.turn.card.songId).toBe('F');
    expect(table.deck.map(({ songId }) => songId)).toEqual(['G', 'H']);
    expect(table.upcoming).toEqual(['I']);
  });

  it('has a Card for 2 more guests who join after the Cards are dealt and before the game starts', async () => {
    const { loader } = setUp();
    await game.set(lobby('Kasia'));
    const { cards, upcoming } = await loader.deal(['A', 'B', 'C', 'D', 'E'].map(linkOnly));
    const { players, table } = start(['Ola', 'Jan'].reduce(join, await game.get()), {
      cards,
      upcoming,
      collections: ['x'],
      random: () => 0,
    });
    expect(players.map(({ timeline }) => idsIn(timeline)).sort()).toEqual([['A'], ['B'], ['C']]);
    expect(table).toMatchObject({ turn: { card: { songId: 'D' } }, deck: [], upcoming: ['E'] });
  });

  it('does not load Cards for a player who left while the Cards load', async () => {
    const { loader } = setUp();
    await game.set(lobby('Kasia', 'Ola'));
    whileLoading.A = () => game.set(lobby('Kasia'));
    const { cards, upcoming } = await loader.deal(['A', 'B', 'C', 'D', 'E'].map(linkOnly));
    expect(cards.map(({ songId }) => songId)).toEqual(['A', 'B', 'C', 'D']);
    expect(upcoming).toEqual(['E']);
  });

  it('leaves out a Song that the host switches off while the Cards load, loaded or not', async () => {
    const { loader } = setUp();
    await game.set(lobby('Kasia'));

    whileLoading.C = async () => {
      switchedOff = ['A', 'C', 'D', 'G'];
    };

    const { cards, upcoming } = await loader.deal(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'].map(linkOnly));
    expect(cards.map(({ songId }) => songId)).toEqual(['B', 'E', 'F', 'H']);
    expect(upcoming).toEqual(['I']);
    expect(asked).toEqual(['A', 'B', 'C', 'E', 'F', 'H']);
  });

  it('gives the Cards the edits that the host saves while they load, and asks Spotify for each Song once', async () => {
    const { loader, changeGame } = setUp();
    deck = ['A', 'B', 'C', 'D', 'E'].map(linkOnly);
    await game.set(lobby('Kasia'));

    const save = async (song: Song): Promise<void> => {
      deck = deck.map((old) => (old.songId === song.songId ? song : old)).reverse();
      await changeGame((state) => editCard(state, song.songId, song));
    };

    whileLoading.B = () => save({ ...linkOnly('A'), year: 1971 });
    whileLoading.C = () => save(full('C', 1973));
    whileLoading.D = () => save({ ...linkOnly('D'), title: 'My D' });
    whileReading[1] = () => save({ ...linkOnly('B'), year: 1972 });

    const { cards, upcoming } = await loader.deal(deck);

    expect(cards).toEqual([
      { songId: 'A', sources: { spotifyId: 'A' }, title: 'Song A', artist: 'Band A', year: 1971, spotify: true },
      { songId: 'B', sources: { spotifyId: 'B' }, title: 'Song B', artist: 'Band B', year: 1972, spotify: true },
      { songId: 'C', sources: { spotifyId: 'C' }, title: 'Title C', artist: 'Artist C', year: 1973, spotify: true },
      { songId: 'D', sources: { spotifyId: 'D' }, title: 'My D', artist: 'Band D', year: 1990, spotify: true },
    ]);
    expect(upcoming).toEqual(['E']);
    expect(asked).toEqual(['A', 'B', 'C', 'D']);
  });

  it('ends the start also when the game changes during each read of the edits', async () => {
    const { loader, changeGame } = setUp();
    await game.set(lobby('Kasia'));

    for (let read = 1; read <= 10; read += 1) {
      whileReading[read] = () => changeGame(unchanged);
    }

    expect((await loader.deal(['A', 'B', 'C', 'D'].map(linkOnly))).cards).toHaveLength(4);
    expect(deckReads).toBe(3);
  });

  it('loads 2 Cards ahead after a change that draws, from the queue, in order, and does not wait for them', async () => {
    const { loader, changeGame } = setUp();
    deck = ['A', 'B', 'C', 'D'].map(linkOnly);
    await game.set(revealed(playing([card('Y'), card('Z')], ['A', 'B', 'C', 'D'])));
    const { after } = await changeGame(goOn);
    expect(after.table).toMatchObject({ turn: { card: { songId: 'Y' } }, upcoming: ['A', 'B', 'C', 'D'] });
    await loader.idle();
    const table = startedGame(await game.get()).table;
    expect(idsIn(table.deck)).toEqual(['Z', 'A']);
    expect(table.upcoming).toEqual(['B', 'C', 'D']);
  });

  it('drops a queued card that left the deck (switched off) or whose fetch fails', async () => {
    const { loader, changeGame } = setUp();
    deck = ['B', 'C'].map(linkOnly);
    failing.add('B');
    await game.set(playing([], ['A', 'B', 'C']));
    await changeGame(unchanged);
    await loader.idle();
    const table = startedGame(await game.get()).table;
    expect(idsIn(table.deck)).toEqual(['C']);
    expect(table.upcoming).toEqual([]);
  });

  it('reads the collection files once for a fill, not once per card', async () => {
    const { loader, changeGame } = setUp();
    deck = ['A', 'B', 'C'].map(linkOnly);
    await game.set(playing([], ['A', 'B', 'C']));
    await changeGame(unchanged);
    await loader.idle();
    expect(idsIn(startedGame(await game.get()).table.deck)).toEqual(['A', 'B']);
    expect(deckReads).toBe(1);
  });

  it('drops all queued Songs that left the Collections in one saved change, after one read of the files', async () => {
    const { loader, changeGame } = setUp();
    deck = ['C', 'E'].map(linkOnly);
    await game.set(playing([], ['A', 'B', 'C', 'D', 'E', 'F']));
    const update = jest.spyOn(game, 'update');
    await changeGame(unchanged);
    await loader.idle();
    const table = startedGame(await game.get()).table;
    expect({ deck: idsIn(table.deck), upcoming: table.upcoming }).toEqual({ deck: ['C', 'E'], upcoming: [] });
    expect({ deckReads, saves: update.mock.calls.length }).toEqual({ deckReads: 1, saves: 4 });
  });

  it('gives a queued Song the edit that the host makes while the Card before it loads', async () => {
    const { loader, changeGame } = setUp();
    const edited = { ...full('B', 1999), title: 'New title' };
    deck = [linkOnly('A'), full('B', 1980)];

    whileLoading.A = async () => {
      deck = [linkOnly('A'), edited];
      await changeGame((state) => editCard(state, 'B', { title: edited.title, year: edited.year }));
    };

    await game.set(playing([], ['A', 'B']));
    await changeGame(unchanged);
    await loader.idle();
    expect(startedGame(await game.get()).table.deck[1]).toEqual({
      songId: 'B',
      sources: { spotifyId: 'B' },
      title: 'New title',
      artist: 'Artist B',
      year: 1999,
    });
  });

  describe('an edit of the Song that loads right now', () => {
    const withYear = (year: number): Song => ({ ...linkOnly('A'), year });

    const confirmYear = async (changeGame: ChangeGame, year: number): Promise<void> => {
      deck = [withYear(year)];
      await changeGame((state) => editCard(state, 'A', { year }));
    };

    it('gives its Card the new year, with one Spotify request', async () => {
      const { loader, changeGame } = setUp();
      deck = [withYear(1980)];
      whileLoading.A = () => confirmYear(changeGame, 1999);
      await game.set(playing([], ['A']));
      await changeGame(unchanged);
      await loader.idle();
      expect(startedGame(await game.get()).table).toMatchObject({
        deck: [{ songId: 'A', sources: { spotifyId: 'A' }, title: 'Song A', artist: 'Band A', year: 1999 }],
        upcoming: [],
      });
      expect(asked).toEqual(['A']);
    });

    it('also counts when it lands while the loader reads the Collections again', async () => {
      const { loader, changeGame } = setUp();
      deck = [withYear(1980)];
      whileLoading.A = () => confirmYear(changeGame, 1999);
      whileReading[2] = () => confirmYear(changeGame, 2001);
      await game.set(playing([], ['A']));
      await changeGame(unchanged);
      await loader.idle();
      expect(startedGame(await game.get()).table.deck).toMatchObject([{ songId: 'A', year: 2001 }]);
      expect({ asked, deckReads }).toEqual({ asked: ['A'], deckReads: 3 });
    });
  });

  it('adds each Card after 3 reads of the Collections at most when a change comes during every read', async () => {
    const { loader, changeGame } = setUp();
    const changesInARow = 20;
    deck = ['A', 'B'].map(linkOnly);

    for (let read = 1; read <= changesInARow; read += 1) {
      whileReading[read] = () => expect(changeGame(() => refuse('paused'))).rejects.toThrow('paused');
    }

    await game.set(playing([], ['A', 'B']));
    await changeGame(unchanged);
    await loader.idle();
    expect(idsIn(startedGame(await game.get()).table.deck)).toEqual(['A', 'B']);
    expect({ asked, deckReads }).toEqual({ asked: ['A', 'B'], deckReads: 6 });
  });

  it('loads the Songs of a new game with another Collection when the fill of the old game still runs', async () => {
    const { loader, changeGame } = setUp();
    deck = [linkOnly('OLD')];

    whileLoading.OLD = async () => {
      deck = ['A', 'B', 'C'].map(linkOnly);
      await game.set(playing([], ['A', 'B', 'C']));
      await changeGame(unchanged);
    };

    await game.set(playing([], ['OLD']));
    await changeGame(unchanged);
    await loader.idle();
    const table = startedGame(await game.get()).table;
    expect({ deck: idsIn(table.deck), upcoming: table.upcoming }).toEqual({ deck: ['A', 'B'], upcoming: ['C'] });
  });

  it('makes a change wait when the deck is empty and a card is still loading, so the game does not end early', async () => {
    const { changeGame } = setUp();
    deck = ['A', 'B'].map(linkOnly);
    await game.set(revealed(playing([], ['A', 'B'])));
    const { after } = await changeGame(goOn);
    expect(after).toMatchObject({ phase: 'playing', table: { turn: { card: { songId: 'A' } } } });
  });

  it('gives each of two changes at the same moment a Card when only one is ready', async () => {
    const { changeGame } = setUp();
    deck = ['A', 'B'].map(linkOnly);
    await game.set(revealed(playing([card('Z')], ['A', 'B'])));
    const played = await Promise.all([changeGame((state) => revealed(playingGame(goOn(state)))), changeGame(goOn)]);
    expect(played.map(({ after }) => [after.phase, startedGame(after).table.turn.card.songId])).toEqual([
      ['playing', 'Z'],
      ['playing', 'A'],
    ]);
  });

  it('saves a change that draws no Card at once with an empty deck, and loads the next Card after it', async () => {
    const { loader, changeGame } = setUp();
    deck = [linkOnly('A')];
    let release = (): void => undefined;

    whileLoading.A = () =>
      new Promise<void>((resolve) => {
        release = resolve;
      });

    await game.set(playing([], ['A']));
    const { after } = await changeGame(paused);
    expect(after.table).toMatchObject({ paused: true, deck: [], upcoming: ['A'] });

    while (!asked.length) {
      await new Promise((resolve) => setImmediate(resolve));
    }

    release();
    await loader.idle();
    expect(idsIn(startedGame(await game.get()).table.deck)).toEqual(['A']);
  });

  describe('when Spotify fails (not "cannot play")', () => {
    const forever = Infinity;

    it('keeps the card and tries it again: one failed request does not drop it', async () => {
      const { loader, changeGame } = setUp();
      deck = ['A', 'B'].map(linkOnly);
      outage.set('A', 1);
      await game.set(playing([], ['A', 'B']));
      await changeGame(unchanged);
      await loader.idle();
      expect(idsIn(startedGame(await game.get()).table.deck)).toEqual(['A', 'B']);
      expect(asked).toEqual(['A', 'A', 'B']);
    });

    it('stops the fill after 2 failures in a row, leaves the whole queue in place and loads it after a later change', async () => {
      const { loader, changeGame } = setUp();
      deck = ['A', 'B', 'C'].map(linkOnly);
      outage.set('A', forever);
      await game.set(playing([], ['A', 'B', 'C']));
      await changeGame(unchanged);
      await loader.idle();
      expect(asked).toEqual(['A', 'A']);
      expect(startedGame(await game.get()).table.upcoming).toEqual(['A', 'B', 'C']);
      outage.delete('A');
      await changeGame(unchanged);
      await loader.idle();
      expect(idsIn(startedGame(await game.get()).table.deck)).toEqual(['A', 'B']);
    });

    it('refuses a change with "spotify-failed" when the deck is empty and the fill stopped, and the game stays as it is', async () => {
      const { changeGame } = setUp();
      deck = ['A', 'B', 'C', 'D'].map(linkOnly);

      for (const id of ['A', 'B', 'C', 'D']) {
        outage.set(id, forever);
      }

      await game.set(revealed(playing([], ['A', 'B', 'C', 'D'])));
      const before = await game.get();
      await expect(changeGame(goOn)).rejects.toMatchObject({ message: 'spotify-failed' });
      expect(asked).toEqual(['A', 'A']);
      expect(await game.get()).toEqual(before);
    });

    it('lets a change through when the deck has a card, even if the next cannot load', async () => {
      const { changeGame } = setUp();
      deck = [linkOnly('A')];
      outage.set('A', forever);
      await game.set(revealed(playing([card('Z')], ['A'])));
      expect(startedGame((await changeGame(goOn)).after).table.turn.card.songId).toBe('Z');
    });

    it('refuses the start with "spotify-failed" and clears the progress', async () => {
      const { loader } = setUp();
      outage.set('C', forever);
      await game.set(lobby('Kasia', 'Ola'));
      await expect(loader.deal(['A', 'B', 'C', 'D', 'E', 'F'].map(linkOnly))).rejects.toMatchObject({
        message: 'spotify-failed',
      });
      expect(asked).toEqual(['A', 'B', 'C', 'C']);
      expect(loader.progress()).toBeNull();
    });

    it('starts with the loaded Cards when a guest joins during the last load and only the Cards ahead are missing', async () => {
      const { loader } = setUp();
      outage.set('E', forever);
      whileLoading.D = () => game.update((state) => join(state, 'Ola'));
      await game.set(lobby('Kasia'));
      const { cards, upcoming } = await loader.deal(['A', 'B', 'C', 'D', 'E', 'F'].map(linkOnly));
      expect(cards.map(({ songId }) => songId)).toEqual(['A', 'B', 'C', 'D']);
      expect(upcoming).toEqual(['E', 'F']);
      expect(loader.progress()).toBeNull();
    });

    it('refuses the start when a guest joins while Spotify fails and the first Turn gets no Card', async () => {
      const { loader } = setUp();
      outage.set('C', forever);
      whileLoading.C = () => game.set(lobby('Kasia', 'Ola'));
      await game.set(lobby('Kasia'));
      await expect(loader.deal(['A', 'B', 'C', 'D'].map(linkOnly))).rejects.toMatchObject({
        message: 'spotify-failed',
      });
    });

    it('survives a single failed request at the start', async () => {
      const { loader } = setUp();
      outage.set('B', 1);
      await game.set(lobby('Kasia', 'Ola'));
      const { cards } = await loader.deal(['A', 'B', 'C', 'D', 'E'].map(linkOnly));
      expect(cards.map(({ songId }) => songId)).toEqual(['A', 'B', 'C', 'D', 'E']);
    });
  });

  it('does not wait when the queue is empty or the game does not run', async () => {
    const { changeGame } = setUp();
    await changeGame(unchanged);
    await game.set(playing([], []));
    await changeGame(unchanged);
    expect(asked).toEqual([]);
  });
});

describe('a game with a deck of Spotify links only (routes)', () => {
  let party: TestParty;
  let release: () => void;

  beforeEach(async () => {
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    party = await startLinkOnlyApp({ music: createFakeMusic({ trackGate: () => gate }) });
  });
  afterEach(() => party.stop());

  const loading = async () =>
    ((await (await fetch(`${party.url}/api/host/game/loading`)).json()) as { progress: unknown }).progress;

  const untilLoading = async (): Promise<void> => {
    for (let i = 0; i < 100 && !(await loading()); i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  };

  const untilDeckHas = async (cards: number): Promise<void> => {
    for (let i = 0; i < 100 && startedGame(await party.game()).table.deck.length < cards; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  };

  it('loads the start cards behind a loading screen, keeps 2 ready, and keeps no year of them', async () => {
    await party.readyToStart(LINK_ONLY_GUESTS);

    const started = party.start();
    await untilLoading();
    expect(await loading()).toEqual({ done: 0, total: 5 });
    expect((await party.start()).status).toBe(400);
    release();
    expect((await started).status).toBe(204);
    expect(await loading()).toBeNull();

    const { players, table } = startedGame(await party.game());
    const shuffled = shuffle(LINK_ONLY_IDS, () => 0);
    const dealt = [...players.flatMap(({ timeline }) => timeline), table.turn.card, ...table.deck];
    expect(dealt.map(({ songId }) => songId).sort()).toEqual(shuffled.slice(0, 5).sort());
    expect(
      dealt.every(
        ({ songId, sources, spotify, ...data }) => JSON.stringify(data) === JSON.stringify(fakeTrack(songId)),
      ),
    ).toBe(true);
    expect(table.deck).toHaveLength(2);
    expect(table.upcoming).toEqual(shuffled.slice(5));

    const active = players.find((p) => p.id === table.turn.playerId)!;
    expect((await party.send('/api/player/skip', {}, active)).status).toBe(204);
    await untilDeckHas(2);
    expect(startedGame(await party.game()).table.deck.map(({ songId }) => songId)).toEqual([
      table.deck[1].songId,
      shuffled[5],
    ]);

    expect(await party.store.get('years')).toBeNull();
    expect((await party.send('/api/host/game/end-game')).status).toBe(204);
    expect((await party.game()).table).toBeNull();
  });
});

describe('a whole game with Spotify links only', () => {
  it('uses every Card before it ends, although each Card loads slower than the players move', async () => {
    const music = createFakeMusic({ trackGate: () => new Promise((resolve) => setTimeout(resolve, 5)) });
    const party = await startLinkOnlyApp({ music });
    const guests = await party.startGame(LINK_ONLY_GUESTS);
    const songsOfTurns: string[] = [];

    for (let state = await party.game(); state.phase === 'playing'; state = await party.game()) {
      const { turn } = startedGame(state).table;
      songsOfTurns.push(turn.card.songId);
      const active = guests.find(({ playerId }) => playerId === turn.playerId)!;
      expect((await party.send('/api/player/answer', { position: 0 }, active)).status).toBe(204);
      expect((await party.send('/api/host/game/next')).status).toBe(204);
    }

    expect((await party.game()).phase).toBe('ended');
    expect(songsOfTurns).toEqual(shuffle(LINK_ONLY_IDS, () => 0).slice(LINK_ONLY_GUESTS.players.length));
    await party.stop();
  });
});

describe('a server start with a finished game', () => {
  let store: KvStore;
  let party: TestParty;

  beforeEach(async () => {
    store = new KvStore(':memory:');
    await createGameDocument(store).set({ ...playing([], []), phase: 'ended', result: [] });
  });
  afterEach(async () => {
    await party.stop();
    store.close();
  });

  it('goes to the Lobby like "Zakończ grę" does, and forgets the covers', async () => {
    const clear = jest.fn();
    party = await startLinkOnlyApp({ store, covers: Object.assign(async () => null, { clear }) });

    for (let i = 0; i < 100 && !clear.mock.calls.length; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    expect(clear).toHaveBeenCalled();
    expect(await party.game()).toMatchObject({ phase: 'lobby', table: null });
  });

  it('deletes the old years', async () => {
    await store.put('years', { dataVersion: 1, data: { L01: { status: 'unsure', year: 1990, reason: 'no-match' } } });
    party = await startLinkOnlyApp({ store });

    for (let i = 0; i < 100 && (await store.get('years')); i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    expect(await store.get('years')).toBeNull();
  });
});

describe('a server start with a running game while Spotify is down', () => {
  it('starts the clock of the turn although the deck is empty and its next card cannot load', async () => {
    const store = new KvStore(':memory:');
    await createGameDocument(store).set(playing([], ['L01']));
    const music = createFakeMusic();

    music.track = async () => {
      throw new MusicError('failed');
    };

    const party = await startLinkOnlyApp({ store, music });

    for (let i = 0; i < 100 && !startedGame(await party.game()).table.turn.clock; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    expect(startedGame(await party.game()).table.turn.clock).toMatchObject({ name: 'selection' });
    await party.stop();
    store.close();
  });
});

describe('the store file after a link-only game', () => {
  it('holds no Spotify song data once the game is over', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'store-file-'));
    const file = path.join(dir, 'store.sqlite');
    const store = new KvStore(file);
    const party = await startLinkOnlyApp({ store });
    await party.startGame(LINK_ONLY_GUESTS);
    const { players, table } = startedGame(await party.game());
    const active = players.find((player) => player.id === table.turn.playerId)!;
    await party.send('/api/player/skip', {}, active);
    await party.send('/api/host/game/end-game');
    await party.stop();
    store.close();
    const stored = readFileSync(file).toString('latin1');

    for (const id of LINK_ONLY_IDS) {
      expect(stored).not.toContain(fakeTrack(id).title);
    }

    rmSync(dir, { recursive: true });
  });
});

describe('the cover cache of a link-only game', () => {
  it('is cleared at the start and with End game', async () => {
    const clear = jest.fn();
    const party = await startLinkOnlyApp({ covers: Object.assign(async () => null, { clear }) });
    await party.startGame(LINK_ONLY_GUESTS);
    const afterStart = clear.mock.calls.length;
    expect(afterStart).toBeGreaterThan(0);
    await party.send('/api/host/game/end-game');
    expect(clear.mock.calls.length).toBeGreaterThan(afterStart);
    await party.stop();
  });
});

describe('"Start gry" while Spotify is down', () => {
  let party: TestParty;
  let down: boolean;
  let gate: Promise<void> | undefined;
  let music: FakeMusic;

  beforeEach(async () => {
    down = true;
    gate = undefined;
    music = createFakeMusic();
    const songData = music.track;

    music.track = async (spotifyId) => {
      await gate;

      if (down) {
        throw new MusicError('failed');
      }

      return songData(spotifyId);
    };

    party = await startLinkOnlyApp({ music });
    await party.readyToStart(LINK_ONLY_GUESTS);
  });
  afterEach(() => party.stop());

  it('refuses with spotify-failed, stays in the lobby and lets the host try again', async () => {
    const res = await party.start();
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'spotify-failed' });
    expect(await (await fetch(`${party.url}/api/host/game/loading`)).json()).toEqual({ progress: null });
    expect(await party.game()).toMatchObject({ phase: 'lobby', introId: null });
    down = false;
    expect((await party.start()).status).toBe(204);
  });

  it('answers a Move that took the last ready Card as done, and refuses the next one with no change', async () => {
    const DURATION_MS = 180_000;
    const play = music.player.play;

    music.player.play = async (...call) => {
      await play(...call);

      return DURATION_MS;
    };

    down = false;
    expect((await party.start()).status).toBe(204);
    await party.whenDeckIdle();
    down = true;
    const { players, table } = startedGame(await party.game());
    const active = players.find((p) => p.id === table.turn.playerId)!;

    for (const { songId } of table.deck) {
      expect((await party.send('/api/player/skip', {}, active)).status).toBe(204);
      expect(startedGame(await party.game()).table.turn).toMatchObject({
        card: { songId },
        durationMs: DURATION_MS,
        problem: null,
      });
    }

    await party.whenDeckIdle();
    const before = await party.game();
    expect(await errorOf(await party.send('/api/host/game/omit-song', { turnId: before.table!.turn.id }))).toEqual({
      status: 400,
      error: 'spotify-failed',
    });
    expect(await party.game()).toEqual(before);
  });

  it('ends the game and pauses the song at once while the next Card still loads', async () => {
    const DURATION_MS = 180_000;
    const play = music.player.play;
    let release = (): void => undefined;

    music.player.play = async (...call) => {
      await play(...call);

      return DURATION_MS;
    };

    down = false;
    expect((await party.start()).status).toBe(204);
    await party.whenDeckIdle();
    gate = new Promise<void>((resolve) => (release = resolve));
    const { players, table } = startedGame(await party.game());
    const active = players.find((p) => p.id === table.turn.playerId)!;

    try {
      for (const { songId } of table.deck) {
        expect((await party.send('/api/player/skip', {}, active)).status).toBe(204);
        expect(startedGame(await party.game()).table.turn).toMatchObject({
          card: { songId },
          durationMs: DURATION_MS,
        });
      }

      expect(startedGame(await party.game()).table.deck).toEqual([]);
      music.calls.length = 0;
      expect((await party.send('/api/host/game/end-game')).status).toBe(204);
      expect(music.calls[0]).toMatchObject({ action: 'pause' });
    } finally {
      release();
      await party.whenDeckIdle();
    }
  });

  it('takes a Verdict at once while "Następny" waits for the next Card, and the Token stays after it', async () => {
    let release = (): void => undefined;
    down = false;
    expect((await party.start()).status).toBe(204);
    await party.whenDeckIdle();

    const activeOnTurn = async () => {
      const { players, table } = await party.game();

      return { active: players.find(({ id }) => id === table!.turn.playerId)!, turnId: table!.turn.id };
    };

    const first = await activeOnTurn();
    await party.send('/api/player/answer', { position: 0 }, first.active);
    await party.send('/api/host/game/verdict', { accepted: true, turnId: first.turnId });
    await party.send('/api/host/game/next', { turnId: first.turnId });
    await party.whenDeckIdle();

    const { active } = await activeOnTurn();
    const tokens = async () => (await party.game()).players.find(({ id }) => id === active.id)!.tokens;
    gate = new Promise<void>((resolve) => (release = resolve));

    try {
      await party.send('/api/player/skip', {}, active);
      const { turnId } = await activeOnTurn();
      await party.send('/api/player/answer', { position: 0 }, active);
      await party.send('/api/player/trade', {}, first.active);
      expect((await party.game()).table).toMatchObject({ deck: [], turn: { id: turnId, step: 'revealed' } });
      expect(await tokens()).toBe(1);

      const next = party.send('/api/host/game/next', { turnId });
      const verdict = await party.send('/api/host/game/verdict', { accepted: true, turnId });

      expect(verdict.status).toBe(204);
      expect((await party.game()).table!.turn.id).toBe(turnId);
      expect(await tokens()).toBe(2);

      release();
      expect((await next).status).toBe(204);
      expect((await party.game()).table!.turn.id).not.toBe(turnId);
      expect(await tokens()).toBe(2);
    } finally {
      release();
      await party.whenDeckIdle();
    }
  });

  it('answers a Skip to a Song that Spotify cannot play as done, and shows the problem when no Card is left', async () => {
    down = false;
    expect((await party.start()).status).toBe(204);
    await party.whenDeckIdle();
    down = true;
    const { players, table } = startedGame(await party.game());
    const active = players.find((p) => p.id === table.turn.playerId)!;
    const lastReady = table.deck.at(-1)!;
    const play = music.player.play;

    music.player.play = async (trackUri, ...rest) => {
      if (trackUri === `spotify:track:${lastReady.songId}`) {
        throw new MusicError('song-unavailable');
      }

      return play(trackUri, ...rest);
    };

    for (let skips = 0; skips < table.deck.length; skips += 1) {
      expect((await party.send('/api/player/skip', {}, active)).status).toBe(204);
    }

    expect(table.upcoming).not.toEqual([]);
    expect((await party.game()).table).toMatchObject({
      turn: { card: lastReady, problem: 'song-unavailable' },
      deck: [],
      upcoming: table.upcoming,
    });
  });

  it('keeps the game going without a wait when the deck runs dry mid-game, and ends it at once on request', async () => {
    down = false;
    expect((await party.start()).status).toBe(204);
    const { players, table } = startedGame(await party.game());
    const active = players.find((p) => p.id === table.turn.playerId)!;
    down = true;

    for (let i = 0; i < 3; i += 1) {
      await party.send('/api/player/skip', {}, active);
    }

    const started = Date.now();
    expect((await party.send('/api/host/game/end-game')).status).toBe(204);
    expect(Date.now() - started).toBeLessThan(1_000);
    expect((await party.game()).phase).toBe('lobby');
  });
});

describe('"Start gry" with a deck of Spotify links only', () => {
  let party: TestParty;
  let release: () => void;
  let asked: string[];

  beforeEach(async () => {
    asked = [];
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const music = createFakeMusic({ trackGate: () => gate });
    const songData = music.track;

    music.track = (spotifyId) => {
      asked.push(spotifyId);

      return songData(spotifyId);
    };

    party = await startLinkOnlyApp({ music });
    await party.readyToStart(LINK_ONLY_GUESTS);
  });
  afterEach(() => party.stop());

  const loadingStarted = async (): Promise<void> => {
    for (let i = 0; i < 100 && !asked.length; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  };

  it('does not fetch twice when "Start gry" is clicked twice at once', async () => {
    const both = Promise.all([party.start(), party.start()]);
    await loadingStarted();
    release();
    expect((await both).map(({ status }) => status).sort()).toEqual([204, 400]);
    expect(new Set(asked).size).toBe(asked.length);
    expect(asked).toHaveLength(5);
  });

  it('starts the game when the host goes back to the Lobby only after the Cards began to load', async () => {
    const started = party.start();
    await loadingStarted();
    const { introId } = (await party.game()) as LobbyGame;

    expect(await errorOf(await party.send('/api/host/game/stop-intro', { introId }))).toEqual({
      status: 400,
      error: 'already-started',
    });

    release();
    expect((await started).status).toBe(204);
    expect((await party.game()).phase).toBe('playing');
  });

  it('gets more cards when players join during the loading screen, so the deck still covers them', async () => {
    const started = party.start();
    await loadingStarted();

    for (const name of ['Ewa', 'Jan', 'Adam', 'Zofia']) {
      await party.send('/api/join', { name });
    }

    release();
    expect((await started).status).toBe(204);
    const { phase, players, table } = startedGame(await party.game());
    expect(phase).toBe('playing');
    expect(players).toHaveLength(6);
    expect(players.every(({ timeline }) => timeline.length === 1)).toBe(true);
    expect(table.turn.card.songId).toBeTruthy();
  });
});
