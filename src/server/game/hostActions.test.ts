import { MAX_TOKENS } from '../../shared/game';
import { JOINED_AT, card, join, lobby, refusal, runningGame, withPlayer } from '../testing/gameFixtures';
import { omitSong, requirePhoneless, setPaused } from './hostActions';
import { joinLobby } from './lobby';
import { next } from './nextTurn';
import { removePlayer } from './removal';
import type { GameState, PlayingGame } from './state';
import { claimSteal, startSteal, steal, thiefTimeout } from './steal';
import { playingGame, withTurn } from './table';
import { endedTurn, giveAnswer, judgeAnswer, reveal } from './turn';

const DECK = [
  card(1, 1977),
  card(2, 1983),
  card(3, 1992),
  card(4, 2018),
  card(5, 1990),
  card(6, 1975),
  card(7, 2001),
  card(8, 1969),
];

const playing = (...names: string[]): PlayingGame => runningGame(lobby(...names), DECK);

describe('pause', () => {
  it('sets and clears the pause, and does nothing when it is already so', () => {
    const state = playing('Kasia', 'Ola');
    const paused = setPaused(state, true);

    expect(paused.table?.paused).toBe(true);
    expect(setPaused(paused, true)).toBe(paused);
    expect(setPaused(paused, false).table?.paused).toBe(false);
  });

  it('refuses an Answer of the active phone and "Next" while paused', () => {
    const paused = setPaused(playing('Kasia', 'Ola'), true);

    expect(refusal(() => giveAnswer(paused, 'p2', 0))).toBe('paused');
    expect(refusal(() => next(paused))).toBe('paused');
    expect(paused.table?.turn.position).toBeNull();
  });

  it('lets the game go on after the resume', () => {
    const resumed = setPaused(setPaused(playing('Kasia', 'Ola'), true), false);

    expect(giveAnswer(resumed, 'p2', 0).table?.turn.position).toBe(0);
  });

  it('is refused in the lobby', () => {
    expect(refusal(() => setPaused(lobby('Kasia'), true))).toBe('not-playing');
  });
});

describe('omitSong', () => {
  it('gives the same player the next card, free, and keeps the song out of their timeline', () => {
    const state = playing('Kasia', 'Ola');
    const after = omitSong(state);

    expect(after.table?.turn).toMatchObject({ playerId: 'p2', step: 'placing', position: null, card: DECK[3] });
    expect(after.table?.droppedCards).toEqual([DECK[2]]);
    expect(after.players.map(({ tokens }) => tokens)).toEqual([2, 2]);
  });

  it('is refused while paused, with an empty deck and in the lobby', () => {
    const started = playing('Kasia', 'Ola');

    expect(refusal(() => omitSong(setPaused(started, true)))).toBe('paused');
    expect(refusal(() => omitSong({ ...started, table: { ...started.table, deck: [] } }))).toBe('deck-empty');
    expect(refusal(() => omitSong(playingGame(lobby('Kasia'))))).toBe('not-playing');
  });

  it('is refused when nobody is left to play', () => {
    const nobodyLeft = playingGame(removePlayer(playing('Kasia'), 'p1'));

    expect(refusal(() => omitSong(nobodyLeft))).toBe('no-player');
  });

  describe('takes back what the Song gave and cost', () => {
    const NOW = 1_000;
    // Ola (p2) plays. Her Timeline has 1983, and the Card of the Turn is of 1992: Position 1 is right.
    const started = playing('Kasia', 'Ola', 'Tomek');
    const [RIGHT, WRONG] = [1, 0];
    const song = started.table.turn.card;
    const answered = (position: number): PlayingGame => giveAnswer(started, 'p2', position);
    const windowOpen = (position = WRONG): PlayingGame => startSteal(answered(position), NOW);
    const selecting = claimSteal(windowOpen(), 'p1', NOW);
    const noTime = thiefTimeout(selecting, NOW);
    const tokens = (state: PlayingGame): number[] => state.players.map((player) => player.tokens);

    it.each<[string, PlayingGame]>([
      ['a Confirmed selection', answered(RIGHT)],
      ['an open Steal window', windowOpen()],
      ['a Thief who selects', selecting],
      ['a Thief with no time left', noTime],
      ['a confirmed Steal', steal(selecting, 'p1', RIGHT, NOW)],
      ['a wrong reveal, the Card is dropped', reveal(answered(WRONG))],
      ['a right reveal', reveal(answered(RIGHT))],
      ['a right reveal with a Token', judgeAnswer(reveal(answered(RIGHT)), true)],
      ['a wrong reveal with a Token', judgeAnswer(reveal(answered(WRONG)), true)],
      ['a stolen Card', reveal(steal(selecting, 'p1', RIGHT, NOW))],
      ['a Steal of a Card that was right', reveal(steal(claimSteal(windowOpen(RIGHT), 'p1', NOW), 'p1', WRONG, NOW))],
      ['the reveal after a Thief with no time left', reveal(noTime)],
      [
        'the end of the Selection clock',
        {
          ...withTurn(started, endedTurn(started.table.turn, 'timeout')),
          table: { ...started.table, droppedCards: [song], turn: endedTurn(started.table.turn, 'timeout') },
        },
      ],
    ])('%s', (_name, state) => {
      const after = omitSong(state);

      expect(after.players).toEqual(started.players);
      expect(after.table.droppedCards).toEqual([song]);
      expect(after.table.turn).toMatchObject({ playerId: 'p2', step: 'placing', position: null, answer: null });
      expect(after.table.turn.card).toEqual(started.table.deck[0]);
    });

    it('takes no Token from a player who had the most Tokens and so got none', () => {
      const full = withPlayer(answered(RIGHT), 'p2', { tokens: MAX_TOKENS });

      expect(tokens(omitSong(judgeAnswer(reveal(full), true)))).toEqual([2, MAX_TOKENS, 2]);
    });

    it('works when the Thief left the game after the reveal: the Card is dropped once', () => {
      const thiefGone = playingGame(removePlayer(reveal(steal(selecting, 'p1', RIGHT, NOW)), 'p1'));
      const after = omitSong(thiefGone);

      expect(after.players).toEqual(started.players.filter(({ id }) => id !== 'p1'));
      expect(after.table.droppedCards.filter(({ spotifyId }) => spotifyId === song.spotifyId)).toHaveLength(1);
    });
  });
});

describe('requirePhoneless', () => {
  it('passes a Phoneless player and refuses one with a phone or an unknown id', () => {
    const state = playing('Kasia', 'Ola');
    const phoneless = withPlayer(state, 'p2', { phone: false });

    expect(() => requirePhoneless(phoneless, 'p2')).not.toThrow();
    expect(refusal(() => requirePhoneless(phoneless, 'p1'))).toBe('has-phone');
    expect(refusal(() => requirePhoneless(phoneless, 'nobody'))).toBe('no-player');
  });
});

describe('Turn skip', () => {
  it('gets a starting card and 2 tokens at once, but is not in the order until the next round', () => {
    const state = playing('Kasia', 'Ola');
    const withTurnSkip = join(state, 'Tomek');

    expect(withTurnSkip.players[2]).toMatchObject({ id: 'p3', tokens: 2, timeline: [DECK[3]] });
    expect(withTurnSkip.table).toMatchObject({ order: ['p2', 'p1'], turnSkip: ['p3'] });
    expect(withTurnSkip.table?.deck).toEqual(DECK.slice(4));
  });

  it('refuses the name of a player in the game and an eleventh player', () => {
    const state = runningGame(
      lobby('Kasia', 'Ola'),
      Array.from({ length: 20 }, (_, i) => card(i + 1, 1950 + i)),
    );

    expect(joinLobby(state, { name: 'OLA', id: 'x', playerKey: 'x', joinedAt: JOINED_AT })).toEqual({
      ok: false,
      error: 'name-taken',
    });
    const full = Array.from({ length: 8 }, (_, i) => `Gracz ${i}`).reduce<GameState>(
      (game, name) => join(game, name),
      state,
    );
    expect(joinLobby(full, { name: 'Last', id: 'x', playerKey: 'x', joinedAt: JOINED_AT })).toEqual({
      ok: false,
      error: 'lobby-full',
    });
  });

  it('is refused when the deck has no card left for the starting card', () => {
    const state = runningGame(lobby('Kasia', 'Ola'), DECK.slice(0, 4));
    const afterNext = next(reveal(giveAnswer(state, 'p2', 0)));

    expect(joinLobby(afterNext, { name: 'Tomek', id: 'x', playerKey: 'x', joinedAt: JOINED_AT })).toEqual({
      ok: false,
      error: 'no-cards',
    });
  });

  it('adds a Phoneless player: same rules, flagged', () => {
    const result = joinLobby(playing('Kasia', 'Ola'), {
      name: 'Babcia',
      id: 'p3',
      playerKey: 'x',
      joinedAt: JOINED_AT,
      phone: false,
    });

    expect(result.ok && result.player).toMatchObject({ name: 'Babcia', phone: false, tokens: 2 });
  });
});
