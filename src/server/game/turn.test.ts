import { joinLobby } from './lobby';
import { Refusal } from './refusal';
import { newGame, type Card, type GameState } from './state';
import {
  endedTurn,
  insertSorted,
  judgeAnswer,
  giveAnswer,
  next,
  confirmSelection,
  placementIsRight,
  reveal,
  setCover,
  setProblem,
  skipUnavailable,
  start,
  startNextTurn,
  whatComesNext,
  withTurn,
} from './turn';

const AT = '2026-12-07T18:00:00.000Z';
const FIRST = () => 0;

const card = (n: number, year: number): Card => ({
  spotifyId: `song-${n}`,
  title: `Song ${n}`,
  artist: `Artist ${n}`,
  year,
});
const DECK = [card(1, 1977), card(2, 1983), card(3, 1992), card(4, 2018), card(5, 1990), card(6, 1975)];

const lobby = (...names: string[]): GameState =>
  names.reduce((state, name, i) => {
    const result = joinLobby(state, { name, id: `p${i + 1}`, playerKey: `t${i + 1}`, joinedAt: AT });

    if (!result.ok) {
      throw new Error(result.error);
    }

    return result.state;
  }, newGame());

const refusal = (rule: () => unknown): string => {
  try {
    rule();
  } catch (error) {
    if (error instanceof Refusal) {
      return error.message;
    }

    throw error;
  }

  throw new Error('not refused');
};

const timeline = (...years: number[]) => years.map((year) => ({ year }));

describe('placementIsRight', () => {
  it('takes any year on an empty timeline', () => {
    expect(placementIsRight([], 0, 1999)).toBe(true);
  });

  it('checks the first position (before the oldest card)', () => {
    expect(placementIsRight(timeline(1980, 1990), 0, 1975)).toBe(true);
    expect(placementIsRight(timeline(1980, 1990), 0, 1985)).toBe(false);
  });

  it('checks the last position (after the newest card)', () => {
    expect(placementIsRight(timeline(1980, 1990), 2, 2001)).toBe(true);
    expect(placementIsRight(timeline(1980, 1990), 2, 1985)).toBe(false);
  });

  it('checks a middle position', () => {
    expect(placementIsRight(timeline(1980, 1990), 1, 1985)).toBe(true);
    expect(placementIsRight(timeline(1980, 1990), 1, 1995)).toBe(false);
    expect(placementIsRight(timeline(1980, 1990), 1, 1970)).toBe(false);
  });

  it('takes a card with the same year just before or just after that card', () => {
    expect(placementIsRight(timeline(1980, 1990, 2000), 1, 1990)).toBe(true);
    expect(placementIsRight(timeline(1980, 1990, 2000), 2, 1990)).toBe(true);
    expect(placementIsRight(timeline(1990), 0, 1990)).toBe(true);
    expect(placementIsRight(timeline(1990), 1, 1990)).toBe(true);
  });

  it('refuses the same year two positions away', () => {
    expect(placementIsRight(timeline(1980, 1990, 2000), 0, 1990)).toBe(false);
    expect(placementIsRight(timeline(1980, 1990, 2000), 3, 1990)).toBe(false);
  });
});

describe('insertSorted', () => {
  it('puts the card in year order, after cards of the same year', () => {
    const cards = [
      { year: 1980, id: 'a' },
      { year: 1990, id: 'b' },
    ];

    expect(insertSorted(cards, { year: 1990, id: 'c' }).map(({ id }) => id)).toEqual(['a', 'b', 'c']);
    expect(insertSorted(cards, { year: 1970, id: 'd' }).map(({ id }) => id)).toEqual(['d', 'a', 'b']);
    expect(insertSorted(cards, { year: 1985, id: 'e' }).map(({ id }) => id)).toEqual(['a', 'e', 'b']);
    expect(cards).toHaveLength(2);
  });
});

describe('start', () => {
  const started = start(lobby('Kasia', 'Ola', 'Tomek'), { cards: DECK, collections: ['aaae0001'], random: FIRST });

  it('sets a random turn order and deals one face-up starting card per player in that order', () => {
    const table = started.table!;
    expect(started.phase).toBe('playing');
    expect(table.order).toEqual(['p2', 'p3', 'p1']);
    expect(started.players.map(({ id, timeline }) => [id, timeline])).toEqual([
      ['p1', [card(3, 1992)]],
      ['p2', [card(1, 1977)]],
      ['p3', [card(2, 1983)]],
    ]);
  });

  it('starts round 1 with the first player of the order placing the next card', () => {
    const table = started.table!;
    expect(table.round).toBe(1);
    expect(table.turnIndex).toBe(0);
    expect(table.turn).toEqual({
      id: expect.any(String),
      playerId: 'p2',
      card: card(4, 2018),
      step: 'placing',
      position: null,
      selection: null,
      outcome: null,
      cover: null,
      problem: null,
      durationMs: null,
      answer: null,
      steals: [],
      stealEndsAt: null,
      stealRemaining: null,
      stealMs: 10_000,
      thief: null,
      passed: [],
      stolenBy: null,
      autoAdvanceStopped: false,
      ask: null,
      clock: null,
    });
    expect(table.deck).toEqual([card(5, 1990), card(6, 1975)]);
    expect(table.droppedCards).toEqual([]);
    expect(table.collections).toEqual(['aaae0001']);
  });

  it('refuses without players, with too few cards and when the game runs already', () => {
    expect(refusal(() => start(newGame(), { cards: DECK, collections: [], random: FIRST }))).toBe('no-players');
    expect(
      refusal(() => start(lobby('Kasia', 'Ola'), { cards: DECK.slice(0, 2), collections: [], random: FIRST })),
    ).toBe('deck-empty');
    expect(refusal(() => start(started, { cards: DECK, collections: [], random: FIRST }))).toBe('already-started');
  });

  it('lets one player play alone', () => {
    expect(start(lobby('Kasia'), { cards: DECK, collections: [], random: FIRST }).table!.order).toEqual(['p1']);
  });
});

describe('a full turn: Answer, reveal, next', () => {
  const started = start(lobby('Kasia', 'Ola', 'Tomek'), { cards: DECK, collections: ['aaae0001'], random: FIRST });
  const timelineOf = (state: GameState, id: string) => state.players.find((p) => p.id === id)!.timeline;

  it('keeps the card on a right position', () => {
    const answered = giveAnswer(started, 'p2', 1);
    expect(answered.table!.turn).toMatchObject({ step: 'placing', position: 1, outcome: null });

    const revealed = reveal(answered);

    expect(revealed.table!.turn).toMatchObject({ step: 'revealed', position: 1, outcome: 'right' });
    expect(timelineOf(revealed, 'p2')).toEqual([card(1, 1977), card(4, 2018)]);
    expect(revealed.table!.droppedCards).toEqual([]);
  });

  it('puts a same-year card exactly into the position of the Answer', () => {
    const sameYear = start(lobby('Kasia'), { cards: [card(1, 1990), card(2, 1990)], collections: [], random: FIRST });

    expect(timelineOf(reveal(giveAnswer(sameYear, 'p1', 0)), 'p1')).toEqual([card(2, 1990), card(1, 1990)]);
  });

  it('drops the card on a wrong position', () => {
    const revealed = reveal(giveAnswer(started, 'p2', 0));

    expect(revealed.table!.turn.outcome).toBe('wrong');
    expect(timelineOf(revealed, 'p2')).toEqual([card(1, 1977)]);
    expect(revealed.table!.droppedCards).toEqual([card(4, 2018)]);
  });

  it('gives the next player a new card on "Next", and a new round after the last player', () => {
    const second = next(reveal(giveAnswer(started, 'p2', 1)));
    expect(second.table).toMatchObject({ turnIndex: 1, round: 1 });
    expect(second.table!.turn).toMatchObject({ playerId: 'p3', card: card(5, 1990), step: 'placing', position: null });

    const third = next(reveal(giveAnswer(second, 'p3', 0)));
    expect(third.table!.turn).toMatchObject({ playerId: 'p1', card: card(6, 1975) });
    expect(timelineOf(third, 'p3')).toEqual([card(2, 1983)]);
    expect(third.table!.droppedCards).toEqual([card(5, 1990)]);

    const revealedThird = reveal(giveAnswer(third, 'p1', 0));
    expect(timelineOf(revealedThird, 'p1')).toEqual([card(6, 1975), card(3, 1992)]);
    expect(next(revealedThird).phase).toBe('ended');
    const longer = start(lobby('Kasia', 'Ola', 'Tomek'), {
      cards: [...DECK, card(7, 2001)],
      collections: [],
      random: FIRST,
    });
    const round2 = [0, 1, 2].reduce((state) => next(reveal(giveAnswer(state, state.table!.turn.playerId, 0))), longer);
    expect(round2.table).toMatchObject({ turnIndex: 0, round: 2, turn: { playerId: 'p2', card: card(7, 2001) } });
  });

  it('refuses moves out of turn', () => {
    expect(refusal(() => giveAnswer(newGame(), 'p1', 0))).toBe('not-playing');
    expect(refusal(() => giveAnswer(started, 'p1', 0))).toBe('not-your-turn');
    expect(refusal(() => giveAnswer(started, 'p2', 2))).toBe('bad-position');
    expect(refusal(() => giveAnswer(started, 'p2', -1))).toBe('bad-position');
    expect(refusal(() => reveal(started))).toBe('not-your-turn');
    expect(refusal(() => next(started))).toBe('not-revealed');
    const revealed = reveal(giveAnswer(started, 'p2', 1));
    expect(refusal(() => giveAnswer(revealed, 'p2', 0))).toBe('not-your-turn');
    expect(refusal(() => reveal(revealed))).toBe('not-your-turn');
  });

  it('records the Confirmed selection (the Answer step), lets the player change it, and keeps it at the Answer', () => {
    const confirmed = confirmSelection(started, 'p2', 1);
    expect(confirmed.table!.turn).toMatchObject({ position: 1, step: 'placing' });
    expect(confirmSelection(confirmed, 'p2', 0).table!.turn.position).toBe(0);

    expect(giveAnswer(confirmed, 'p2', 1, { title: 'Abc', artist: '' }).table!.turn).toMatchObject({
      position: 1,
      answer: { title: 'Abc' },
    });
  });

  it('refuses a Confirmed selection out of turn, off the timeline or after the turn left the placing step', () => {
    expect(refusal(() => confirmSelection(started, 'p1', 0))).toBe('not-your-turn');
    expect(refusal(() => confirmSelection(started, 'p2', 2))).toBe('bad-position');
    expect(refusal(() => confirmSelection(reveal(giveAnswer(started, 'p2', 1)), 'p2', 0))).toBe('not-your-turn');
  });
});

describe('the next Turn', () => {
  const revealed = reveal(
    giveAnswer(start(lobby('Kasia', 'Ola'), { cards: DECK, collections: [], random: FIRST }), 'p2', 1),
  );

  it('tells who plays next and with which card, and changes nothing', () => {
    const copy = structuredClone(revealed);
    const coming = whatComesNext(revealed, revealed.table!, 1);

    expect(coming).toMatchObject({ kind: 'turn', playerId: 'p1', card: card(4, 2018) });
    expect(revealed).toEqual(copy);
  });

  it('starts that Turn', () => {
    const after = startNextTurn(revealed, revealed.table!, 1);

    expect(after.table).toMatchObject({ turnIndex: 1, deck: DECK.slice(4) });
    expect(after.table!.turn).toMatchObject({ playerId: 'p1', card: card(4, 2018), step: 'placing' });
  });

  it('tells that the game ends when no card is left, and ends it', () => {
    const empty = { ...revealed.table!, deck: [] };

    expect(whatComesNext(revealed, empty, 1)).toEqual({ kind: 'end' });
    expect(startNextTurn(revealed, empty, 1).phase).toBe('ended');
  });

  it('tells that nobody can play, and refuses to start a Turn', () => {
    const nobody = { ...revealed.table!, order: [], turnSkip: [] };

    expect(whatComesNext(revealed, nobody, 0)).toEqual({ kind: 'nobody' });
    expect(refusal(() => startNextTurn(revealed, nobody, 0))).toBe('no-players');
  });
});

describe('endedTurn', () => {
  const turn = {
    ...start(lobby('Kasia'), { cards: DECK, collections: [], random: FIRST }).table!.turn,
    ask: 'open' as const,
  };

  it('reveals the Turn with no card placed and no clock', () => {
    expect(endedTurn({ ...turn, selection: 1, position: 1 }, 'timeout')).toMatchObject({
      step: 'revealed',
      outcome: 'timeout',
      position: null,
      selection: null,
      answer: null,
      ask: null,
      clock: null,
      autoAdvanceStopped: false,
    });
  });

  it('stops the Auto-advance when the Turn ends because nobody plays on', () => {
    expect(endedTurn(turn, 'ended')).toMatchObject({ outcome: 'ended', autoAdvanceStopped: true });
  });
});

describe('the deadline of the Selection', () => {
  const clocked = (endsAt: number | null): GameState => {
    const state = start(lobby('Kasia', 'Ola'), { cards: DECK, collections: [], random: FIRST });

    return withTurn(state, {
      clock: { name: 'selection', endsAt, leftMs: endsAt === null ? 5_000 : null, ms: 60_000 },
    });
  };

  it('accepts an Answer and a Confirmed selection before the deadline', () => {
    expect(giveAnswer(clocked(1_000), 'p2', 0, undefined, 999).table!.turn.position).toBe(0);
    expect(confirmSelection(clocked(1_000), 'p2', 1, 999).table!.turn.position).toBe(1);
  });

  it('refuses an Answer and a Confirmed selection at or after the deadline', () => {
    expect(refusal(() => giveAnswer(clocked(1_000), 'p2', 0, undefined, 1_000))).toBe('time-over');
    expect(refusal(() => confirmSelection(clocked(1_000), 'p2', 1, 1_001))).toBe('time-over');
  });

  it('does not refuse on a paused clock, with no clock or without a time', () => {
    expect(giveAnswer(clocked(null), 'p2', 0, undefined, 9_999).table!.turn.position).toBe(0);
    expect(giveAnswer(clocked(1_000), 'p2', 0).table!.turn.position).toBe(0);
  });
});

describe('song problems and the cover', () => {
  const started = start(lobby('Kasia', 'Ola'), { cards: DECK, collections: [], random: FIRST });

  it('skips a song Spotify cannot play: the card is dropped and the same player gets the next one, free', () => {
    const skipped = skipUnavailable(setProblem(started, 'song-3', 'speaker-offline'), 'song-3');

    expect(skipped.table!.turn).toMatchObject({ playerId: 'p2', card: card(4, 2018), step: 'placing', problem: null });
    expect(skipped.table!.droppedCards).toEqual([card(3, 1992)]);
    expect(skipped.table!.deck).toEqual([card(5, 1990), card(6, 1975)]);
    expect(skipped.table!.turnIndex).toBe(0);
  });

  it('ignores a skip or a problem for a card that is not the current one any more', () => {
    expect(skipUnavailable(started, 'song-1')).toBe(started);
    expect(setProblem(started, 'song-1', 'failed')).toBe(started);
    expect(setCover(started, 'song-1', 'https://i.scdn.co/x')).toBe(started);
  });

  it('keeps the card and shows the problem when the deck has no card left to swap in', () => {
    const lastCard = start(lobby('Kasia', 'Ola'), { cards: DECK.slice(0, 3), collections: [], random: FIRST });

    const stuck = skipUnavailable(lastCard, 'song-3');

    expect(stuck.table!.turn).toMatchObject({ card: card(3, 1992), problem: 'song-unavailable' });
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

describe('tokens and the title and artist answer', () => {
  const started = start(lobby('Kasia', 'Ola', 'Tomek'), { cards: DECK, collections: [], random: FIRST });
  const right = { title: 'song 4', artist: 'ARTIST 4' };
  const tokensOf = (state: GameState, id: string) => state.players.find((p) => p.id === id)!.tokens;
  const withTokens = (state: GameState, tokens: number): GameState => ({
    ...state,
    players: state.players.map((player) => (player.id === 'p2' ? { ...player, tokens } : player)),
  });

  it('gives each player 2 tokens at the start and the table a target of 10', () => {
    expect(started.players.map(({ tokens }) => tokens)).toEqual([2, 2, 2]);
    expect(started.table!.target).toBe(10);
    expect(lobby('Kasia').players[0].tokens).toBe(2);
  });

  it('keeps the answer in the turn with an open verdict before the reveal', () => {
    const answered = giveAnswer(started, 'p2', 1, { title: '  song 4 ', artist: 'ARTIST 4' });

    expect(answered.table!.turn.answer).toEqual({
      title: 'song 4',
      artist: 'ARTIST 4',
      mode: 'type',
      verdict: 'pending',
      tokenGranted: false,
    });
    expect(tokensOf(answered, 'p2')).toBe(2);
  });

  it('keeps an empty Answer as an answer that waits for the host', () => {
    expect(giveAnswer(started, 'p2', 1).table!.turn.answer).toMatchObject({
      title: '',
      artist: '',
      verdict: 'pending',
    });
    expect(giveAnswer(started, 'p2', 1, { title: ' ', artist: '' }).table!.turn.answer).toMatchObject({ title: '' });
  });

  it('gives a token at once for a correct typed answer, also on a wrong position, with no verdict for the host', () => {
    const wrongPosition = reveal(giveAnswer(started, 'p2', 0, right));

    expect(wrongPosition.table!.turn.outcome).toBe('wrong');
    expect(wrongPosition.table!.turn.answer).toEqual({
      title: 'song 4',
      artist: 'ARTIST 4',
      mode: 'type',
      verdict: 'given',
      tokenGranted: true,
    });
    expect(tokensOf(wrongPosition, 'p2')).toBe(3);
  });

  it('leaves a spoken answer to the host, with no text and no token yet', () => {
    const spoken = reveal(giveAnswer(started, 'p2', 1, { title: 'song 4', artist: 'ARTIST 4', mode: 'voice' }));

    expect(spoken.table!.turn.answer).toEqual({
      title: '',
      artist: '',
      mode: 'voice',
      verdict: 'pending',
      tokenGranted: false,
    });
    expect(tokensOf(spoken, 'p2')).toBe(2);
  });

  it('leaves a wrong, a half and an empty answer to the host, with no token yet', () => {
    const answers = [{ title: 'song 4', artist: 'nobody' }, { title: 'nope', artist: 'ARTIST 4' }, undefined];

    answers.forEach((typed) => {
      const revealed = reveal(giveAnswer(started, 'p2', 1, typed));
      expect(revealed.table!.turn.answer).toMatchObject({ verdict: 'pending', tokenGranted: false });
      expect(tokensOf(revealed, 'p2')).toBe(2);
    });
  });

  it('never goes above 5 tokens, and records that no token was given', () => {
    const revealed = reveal(giveAnswer(withTokens(started, 5), 'p2', 1, right));

    expect(tokensOf(revealed, 'p2')).toBe(5);
    expect(revealed.table!.turn.answer).toMatchObject({ verdict: 'given', tokenGranted: false });
  });

  it('gives the token when the host says "+1 żeton" to a spoken answer, also on a wrong position', () => {
    const spoken = reveal(giveAnswer(started, 'p2', 0, { title: '', artist: '', mode: 'voice' }));
    const given = judgeAnswer(spoken, true);

    expect(given.table!.turn.outcome).toBe('wrong');
    expect(tokensOf(given, 'p2')).toBe(3);
    expect(given.table!.turn.answer).toMatchObject({ verdict: 'given', tokenGranted: true });
  });

  it('gives nothing when the host says "Nie"', () => {
    const none = judgeAnswer(reveal(giveAnswer(started, 'p2', 1, { title: 'x', artist: 'y' })), false);

    expect(tokensOf(none, 'p2')).toBe(2);
    expect(none.table!.turn.answer).toMatchObject({ verdict: 'none', tokenGranted: false });
  });

  it('does not exceed 5 when the host gives the token', () => {
    const given = judgeAnswer(reveal(giveAnswer(withTokens(started, 5), 'p2', 1, { title: 'x', artist: 'y' })), true);

    expect(tokensOf(given, 'p2')).toBe(5);
    expect(given.table!.turn.answer).toMatchObject({ verdict: 'given', tokenGranted: false });
  });

  it('decides once: a verdict is refused when the app accepted the answer or the host decided already', () => {
    const accepted = reveal(giveAnswer(started, 'p2', 1, right));
    const decided = judgeAnswer(reveal(giveAnswer(started, 'p2', 1)), true);

    expect(refusal(() => judgeAnswer(accepted, false))).toBe('verdict-decided');
    expect(refusal(() => judgeAnswer(decided, false))).toBe('verdict-decided');
  });

  it('refuses a verdict before the reveal and for a turn without an answer', () => {
    expect(refusal(() => judgeAnswer(giveAnswer(started, 'p2', 1, right), true))).toBe('not-revealed');
    const dropped = withTurn(reveal(giveAnswer(started, 'p2', 1)), { answer: null });
    expect(refusal(() => judgeAnswer(dropped, true))).toBe('no-answer');
    expect(refusal(() => judgeAnswer(newGame(), true))).toBe('not-playing');
  });
});
