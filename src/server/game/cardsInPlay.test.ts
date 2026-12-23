import { STEAL_MS } from '../../shared/game';
import { card as numberedCard, lobby, runningGame } from '../testing/gameFixtures';
import {
  editCard,
  removeFromDeck,
  setCover,
  setDuration,
  setProblem,
  skipUnavailable,
  takeLoaded,
} from './cardsInPlay';
import { joinLobby } from './lobby';
import { playMove } from './move';
import { start } from './startGame';
import { newGame, type Card, type GameState } from './state';
import { giveAnswer, reveal } from './turn';
import { undoLast } from './undo';

const NOW = 1_000_000;
const NEW_DATA = { title: 'New Title', artist: 'New Band', year: 1970 };
const card = (id: string, year: number): Card => ({ spotifyId: id, title: `Song ${id}`, artist: 'Band', year });
const START_KASIA = card('start-kasia', 1980);
const START_OLA = card('start-ola', 1960);
const IN_PLAY = card('in-play', 1990);
const NEXT = card('next', 2000);
const LAST = card('last', 2010);

const playing = (): GameState => {
  const lobby = ['Kasia', 'Ola'].reduce((state, name) => {
    const id = name.toLowerCase();
    const result = joinLobby(state, { name, id, playerKey: `key-${id}`, joinedAt: '2026-12-07T18:00:00.000Z' });

    if (!result.ok) {
      throw new Error(result.error);
    }

    return result.state;
  }, newGame());
  const started = start(lobby, {
    cards: [START_OLA, START_KASIA, IN_PLAY, NEXT, LAST],
    collections: [],
    random: () => 0,
  });

  return { ...started, players: started.players.map((player) => ({ ...player, tokens: 3 })) };
};

const activeId = (state: GameState): string => state.table!.turn.playerId;

const revealedAt = (state: GameState, position: number): GameState => {
  const answer = { title: '', artist: '' };
  const answered = playMove(state, { kind: 'answer', playerId: activeId(state), position, answer, by: 'player' }, NOW);

  return playMove(answered, { kind: 'clock-end' }, NOW + STEAL_MS);
};

const skipped = (state: GameState): GameState => playMove(state, { kind: 'skip', playerId: activeId(state) }, NOW);
const omitted = (state: GameState): GameState =>
  playMove(state, { kind: 'omit-song', turnId: state.table!.turn.id }, NOW);
const loading = (state: GameState, upcoming: string[]): GameState => ({
  ...state,
  table: { ...state.table!, upcoming },
});
const timelineOf = (state: GameState, playerId: string): Card[] =>
  state.players.find(({ id }) => id === playerId)!.timeline;

describe('editCard', () => {
  it('changes the Card of the Turn and a Card in the Deck, and no other Card', () => {
    const before = playing();
    const { table, ...rest } = before;

    expect(editCard(before, 'in-play', NEW_DATA)).toEqual({
      ...rest,
      table: { ...table, turn: { ...table!.turn, card: { ...IN_PLAY, ...NEW_DATA } } },
    });
    expect(editCard(before, 'last', { year: 1970 }).table!.deck).toEqual([NEXT, { ...LAST, year: 1970 }]);
  });

  it('keeps the edit of a Card that an Undo puts back into the Deck', () => {
    const edited = editCard(skipped(playing()), 'next', NEW_DATA);

    expect(edited.table!.turn.card).toEqual({ ...NEXT, ...NEW_DATA });
    expect(undoLast(edited, NOW).table!.deck).toEqual([{ ...NEXT, ...NEW_DATA }, LAST]);
  });

  it('keeps the edit through more than one Undo', () => {
    const edited = editCard(skipped(skipped(playing())), 'in-play', NEW_DATA);

    expect(undoLast(undoLast(edited, NOW), NOW).table!.turn.card).toEqual({ ...IN_PLAY, ...NEW_DATA });
  });

  it('keeps the old data on a Timeline, and gives the new data to the Card that comes back after the Undo of a Reveal', () => {
    const revealed = revealedAt(playing(), 1);
    expect(revealed.undo.at(-1)!.move).toBe('reveal');
    const edited = editCard(revealed, 'in-play', NEW_DATA);

    expect(timelineOf(edited, 'ola')).toEqual([START_OLA, IN_PLAY]);
    const undone = undoLast(edited, NOW);
    expect(undone.table!.turn).toMatchObject({ step: 'stealing', card: { ...IN_PLAY, ...NEW_DATA } });
    expect(timelineOf(undone, 'ola')).toEqual([START_OLA]);
  });

  it('keeps the old data of a Card that is on a Timeline also after the Undo', () => {
    const edited = editCard(skipped(playing()), 'start-ola', NEW_DATA);

    expect(timelineOf(edited, 'ola')).toEqual([START_OLA]);
    expect(timelineOf(undoLast(edited, NOW), 'ola')).toEqual([START_OLA]);
  });

  it('keeps the old data of a Dropped card', () => {
    const edited = editCard(skipped(skipped(playing())), 'in-play', NEW_DATA);

    expect(edited.table!.droppedCards).toEqual([IN_PLAY, NEXT]);
    expect(undoLast(edited, NOW).table!.droppedCards).toEqual([IN_PLAY]);
  });

  it('changes nothing in the Lobby', () => {
    expect(editCard(newGame(), 'in-play', NEW_DATA)).toEqual(newGame());
  });
});

describe('removeFromDeck', () => {
  it('takes the switched-off Songs out of the Deck and out of the Cards that still load', () => {
    const before = playing();

    expect(removeFromDeck(loading(before, ['loads-1', 'loads-2']), ['next', 'loads-1', 'not-in-game'])).toEqual({
      ...before,
      table: { ...before.table, deck: [LAST], upcoming: ['loads-2'] },
    });
  });

  it('keeps the Song in play', () => {
    const before = playing();

    expect(removeFromDeck(before, ['in-play'])).toEqual(before);
  });

  it('does not put a switched-off Song back into the Deck after an Undo', () => {
    const switchedOff = removeFromDeck(skipped(playing()), ['next']);
    expect(switchedOff.table!.turn.card).toEqual(NEXT);

    const undone = undoLast(switchedOff, NOW);
    expect(undone.table!.turn.card).toEqual(IN_PLAY);
    expect(undone.table!.deck).toEqual([LAST]);
  });

  it('brings the Song in play back into its Turn after an Undo, and an earlier Undo does not put it into the Deck', () => {
    const switchedOff = removeFromDeck(skipped(playing()), ['next']);
    const undone = undoLast(skipped(switchedOff), NOW);

    expect(undone.table!.turn.card).toEqual(NEXT);
    expect(undoLast(undone, NOW).table!.deck).toEqual([LAST]);
  });

  it('gives the Card of an Omit song back after its Undo, without the switched-off Song that replaced it', () => {
    const undone = undoLast(removeFromDeck(omitted(playing()), ['next']), NOW);

    expect(undone.table!.turn.card).toEqual(IN_PLAY);
    expect(undone.table!.deck).toEqual([LAST]);
  });

  it('puts a Song that only Omit song switched off back into the Deck after the Undo of the Omit song and of the Move before it', () => {
    const undone = undoLast(omitted(skipped(playing())), NOW);

    expect(undone.table!.turn.card).toEqual(NEXT);
    expect(undoLast(undone, NOW).table!.deck).toEqual([NEXT, LAST]);
  });

  it('changes nothing in the Lobby', () => {
    expect(removeFromDeck(newGame(), ['in-play'])).toEqual(newGame());
  });
});

describe('takeLoaded', () => {
  const LOADED = card('loaded', 1975);

  it('puts the loaded Card at the end of the Deck, once', () => {
    const before = playing();
    const taken = takeLoaded(loading(before, ['loaded', 'other']), 'loaded', LOADED);

    expect(taken).toEqual({ ...before, table: { ...before.table, deck: [NEXT, LAST, LOADED], upcoming: ['other'] } });
    expect(takeLoaded(taken, 'loaded', LOADED)).toBe(taken);
  });

  it.each([
    ['the Deck', LAST],
    ['the Turn', NEXT],
    ['the Dropped cards', IN_PLAY],
    ['a Timeline', START_OLA],
  ])('does not add a Card that is already in %s', (_place, known) => {
    const before = skipped(playing());

    expect(takeLoaded(loading(before, [known.spotifyId]), known.spotifyId, known)).toEqual(before);
  });

  it('drops a Song that has no Card', () => {
    const before = playing();

    expect(takeLoaded(loading(before, ['loaded']), 'loaded', null)).toEqual(before);
  });

  it('does not add a Song that was switched off while it loaded', () => {
    const switchedOff = removeFromDeck(loading(playing(), ['loaded', 'other']), ['loaded']);

    expect(takeLoaded(switchedOff, 'loaded', LOADED)).toBe(switchedOff);
  });
});

describe('song problems and the cover', () => {
  const DECK = [
    numberedCard(1, 1977),
    numberedCard(2, 1983),
    numberedCard(3, 1992),
    numberedCard(4, 2018),
    numberedCard(5, 1990),
    numberedCard(6, 1975),
  ];
  const started = runningGame(lobby('Kasia', 'Ola'), DECK);

  it('skips a song Spotify cannot play: the card is dropped and the same player gets the next one, free', () => {
    const skipped = skipUnavailable(setProblem(started, 'song-3', 'speaker-offline'), 'song-3');

    expect(skipped.table!.turn).toMatchObject({
      playerId: 'p2',
      card: numberedCard(4, 2018),
      step: 'placing',
      problem: null,
    });
    expect(skipped.table!.droppedCards).toEqual([numberedCard(3, 1992)]);
    expect(skipped.table!.deck).toEqual([numberedCard(5, 1990), numberedCard(6, 1975)]);
    expect(skipped.table!.turnIndex).toBe(0);
  });

  it('ignores a music result for a card that is not the current one any more', () => {
    expect(skipUnavailable(started, 'song-1')).toBe(started);
    expect(setProblem(started, 'song-1', 'failed')).toBe(started);
    expect(setDuration(started, 'song-1', 225_000)).toBe(started);
    expect(setCover(started, 'song-1', 'https://i.scdn.co/x')).toBe(started);
  });

  it('keeps the card and shows the problem when the deck has no card left to swap in', () => {
    const lastCard = runningGame(lobby('Kasia', 'Ola'), DECK.slice(0, 3));

    const stuck = skipUnavailable(lastCard, 'song-3');

    expect(stuck.table!.turn).toMatchObject({ card: numberedCard(3, 1992), problem: 'song-unavailable' });
  });

  it('records why the song does not play and clears it', () => {
    const failing = setProblem(started, 'song-3', 'speaker-offline');
    expect(failing.table!.turn.problem).toBe('speaker-offline');
    expect(setProblem(failing, 'song-3', null).table!.turn.problem).toBeNull();
  });

  it('adds the cover only after the reveal', () => {
    expect(setCover(started, 'song-3', 'https://i.scdn.co/x')).toBe(started);
    const revealed = reveal(giveAnswer(started, 'p2', 0));
    expect(setCover(revealed, 'song-3', 'https://i.scdn.co/x').table!.turn.cover).toBe('https://i.scdn.co/x');
  });
});
