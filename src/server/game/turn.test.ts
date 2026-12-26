import { card, lobby, refusal, runningGame, withPlayer } from '../testing/gameFixtures';
import { giveUp } from './ask';
import { next } from './nextTurn';
import { newGame, type PlayingGame } from './state';
import { startSteal } from './steal';
import { withTurn, playingGame, placingTurnOf } from './table';
import { endedTurn, judgeAnswer, giveAnswer, confirmSelection, reveal, select } from './turn';
import { recordUndo, undoLast } from './undo';

const DECK = [card(1, 1977), card(2, 1983), card(3, 1992), card(4, 2018), card(5, 1990), card(6, 1975)];

describe('a full turn: Answer, reveal, next', () => {
  const started = runningGame(lobby('Kasia', 'Ola', 'Tomek'), DECK);
  const timelineOf = (state: PlayingGame, id: string) => state.players.find((p) => p.id === id)!.timeline;

  it('keeps the card on a right position', () => {
    const answered = giveAnswer(started, 'p2', 1);
    expect(answered.table.turn).toMatchObject({ step: 'placing', position: 1 });

    const revealed = reveal(answered);

    expect(revealed.table.turn).toMatchObject({ step: 'revealed', position: 1, outcome: 'right' });
    expect(timelineOf(revealed, 'p2')).toEqual([card(1, 1977), card(4, 2018)]);
    expect(revealed.table.droppedCards).toEqual([]);
  });

  it('puts a same-year card exactly into the position of the Answer', () => {
    const sameYear = runningGame(lobby('Kasia'), [card(1, 1990), card(2, 1990)]);

    expect(timelineOf(reveal(giveAnswer(sameYear, 'p1', 0)), 'p1')).toEqual([card(2, 1990), card(1, 1990)]);
  });

  it('drops the card on a wrong position', () => {
    const revealed = reveal(giveAnswer(started, 'p2', 0));

    expect(revealed.table.turn).toMatchObject({ outcome: 'wrong' });
    expect(timelineOf(revealed, 'p2')).toEqual([card(1, 1977)]);
    expect(revealed.table.droppedCards).toEqual([card(4, 2018)]);
  });

  it('refuses moves out of turn', () => {
    expect(refusal(() => giveAnswer(playingGame(newGame()), 'p1', 0))).toBe('not-playing');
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
    expect(confirmed.table.turn).toMatchObject({ position: 1, step: 'placing' });
    expect(confirmSelection(confirmed, 'p2', 0).table.turn.position).toBe(0);

    expect(giveAnswer(confirmed, 'p2', 1, { title: 'Abc', artist: '' }).table.turn).toMatchObject({
      position: 1,
      answer: { title: 'Abc' },
    });
  });

  it('refuses a Selection after the Confirmed selection, and takes one again after an undo of it', () => {
    const recorded = recordUndo(started, 'trade', 'p2', confirmSelection(started, 'p2', 0));

    expect(refusal(() => select(recorded, 'p2', 1))).toBe('already-confirmed');
    expect(refusal(() => select(recorded, 'p1', 1))).toBe('not-your-turn');
    expect(select(undoLast(recorded, 0), 'p2', 1).table!.turn).toMatchObject({ position: null, selection: 1 });
  });

  it('refuses a Confirmed selection out of turn, off the timeline or after the turn left the placing step', () => {
    expect(refusal(() => confirmSelection(started, 'p1', 0))).toBe('not-your-turn');
    expect(refusal(() => confirmSelection(started, 'p2', 2))).toBe('bad-position');
    expect(refusal(() => confirmSelection(reveal(giveAnswer(started, 'p2', 1)), 'p2', 0))).toBe('not-your-turn');
  });
});

describe('a Timeline with two Cards of the same year', () => {
  const placing = withPlayer(runningGame(lobby('Kasia', 'Ola'), [card(1, 1977), card(2, 1983), card(3, 1988)]), 'p2', {
    timeline: [card(11, 1987), card(12, 1988), card(13, 1988), card(14, 2008)],
  });

  it('refuses a Selection and a Confirmed selection between them', () => {
    expect(refusal(() => select(placing, 'p2', 2))).toBe('bad-position');
    expect(refusal(() => confirmSelection(placing, 'p2', 2))).toBe('bad-position');
  });

  it.each([0, 1, 3, 4])('takes the Position %i', (position) => {
    expect(placingTurnOf(select(placing, 'p2', position).table).selection).toBe(position);
    expect(confirmSelection(placing, 'p2', position).table.turn.position).toBe(position);
  });

  it.each([1, 3])('keeps the Position %i right for that year', (position) => {
    expect(reveal(giveAnswer(placing, 'p2', position)).table.turn).toMatchObject({ outcome: 'right' });
  });

  it('takes the Answer of an old saved game with a Confirmed selection between them on to its Reveal', () => {
    const saved = withTurn(placing, { ...placingTurnOf(placing.table), position: 2, selection: 2, ask: 'yes' });
    const revealed = reveal(giveAnswer(saved, 'p2', 2));

    expect(revealed.table.turn).toMatchObject({ step: 'revealed', outcome: 'right' });
    expect(revealed.players.find(({ id }) => id === 'p2')!.timeline.map(({ spotifyId }) => spotifyId)).toEqual([
      'song-11',
      'song-12',
      'song-3',
      'song-13',
      'song-14',
    ]);
  });
});

describe('the next step of a Turn', () => {
  it('keeps the Music problem and the song length', () => {
    const started = runningGame(lobby('Kasia', 'Ola'), DECK);
    const music = { problem: 'speaker-offline', durationMs: 215_000 } as const;
    const stealing = startSteal(
      giveAnswer(withTurn(started, { ...placingTurnOf(started.table), ...music }), 'p2', 1),
      1_000,
    );

    expect(stealing.table.turn).toMatchObject({ step: 'stealing', ...music });
    expect(reveal(stealing).table.turn).toMatchObject({ step: 'revealed', ...music });
  });
});

describe('endedTurn', () => {
  const { turn } = confirmSelection(runningGame(lobby('Kasia'), DECK), 'p1', 1).table;

  it('reveals the Turn with no card placed and no clock', () => {
    expect(endedTurn(turn, 'timeout')).toMatchObject({
      step: 'revealed',
      outcome: 'timeout',
      position: null,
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
  const clocked = (endsAt: number | null): PlayingGame => {
    const state = runningGame(lobby('Kasia', 'Ola'), DECK);

    return withTurn(state, {
      ...placingTurnOf(state.table),
      clock: {
        name: 'selection',
        ms: 60_000,
        ...(endsAt === null ? { endsAt, leftMs: 5_000 } : { endsAt, leftMs: null }),
      },
    });
  };

  it('accepts an Answer and a Confirmed selection before the deadline', () => {
    expect(giveAnswer(clocked(1_000), 'p2', 0, undefined, 999).table.turn.position).toBe(0);
    expect(confirmSelection(clocked(1_000), 'p2', 1, 999).table.turn.position).toBe(1);
  });

  it('refuses an Answer and a Confirmed selection at or after the deadline', () => {
    expect(refusal(() => giveAnswer(clocked(1_000), 'p2', 0, undefined, 1_000))).toBe('time-over');
    expect(refusal(() => confirmSelection(clocked(1_000), 'p2', 1, 1_001))).toBe('time-over');
  });

  it('does not refuse on a paused clock, with no clock or without a time', () => {
    expect(giveAnswer(clocked(null), 'p2', 0, undefined, 9_999).table.turn.position).toBe(0);
    expect(giveAnswer(clocked(1_000), 'p2', 0).table.turn.position).toBe(0);
  });
});

describe('tokens and the title and artist answer', () => {
  const started = runningGame(lobby('Kasia', 'Ola', 'Tomek'), DECK);
  const right = { title: 'song 4', artist: 'ARTIST 4' };
  const tokensOf = (state: PlayingGame, id: string) => state.players.find((p) => p.id === id)!.tokens;

  it('keeps the answer in the turn with an open verdict before the reveal', () => {
    const answered = giveAnswer(started, 'p2', 1, { title: '  song 4 ', artist: 'ARTIST 4' });

    expect(answered.table.turn.answer).toEqual({
      title: 'song 4',
      artist: 'ARTIST 4',
      mode: 'type',
      verdict: 'pending',
      tokenGranted: false,
    });
    expect(tokensOf(answered, 'p2')).toBe(2);
  });

  it('keeps an empty Answer as an answer that waits for the host', () => {
    expect(giveAnswer(started, 'p2', 1).table.turn.answer).toMatchObject({
      title: '',
      artist: '',
      verdict: 'pending',
    });
    expect(giveAnswer(started, 'p2', 1, { title: ' ', artist: '' }).table.turn.answer).toMatchObject({ title: '' });
  });

  it('gives a token at once for a correct typed answer, also on a wrong position, with no verdict for the host', () => {
    const wrongPosition = reveal(giveAnswer(started, 'p2', 0, right));

    expect(wrongPosition.table.turn).toMatchObject({ outcome: 'wrong' });
    expect(wrongPosition.table.turn.answer).toEqual({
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

    expect(spoken.table.turn.answer).toEqual({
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
      expect(revealed.table.turn.answer).toMatchObject({ verdict: 'pending', tokenGranted: false });
      expect(tokensOf(revealed, 'p2')).toBe(2);
    });
  });

  it('never goes above 5 tokens, and records that no token was given', () => {
    const revealed = reveal(giveAnswer(withPlayer(started, 'p2', { tokens: 5 }), 'p2', 1, right));

    expect(tokensOf(revealed, 'p2')).toBe(5);
    expect(revealed.table.turn.answer).toMatchObject({ verdict: 'given', tokenGranted: false });
  });

  it('gives the token when the host says "+1 żeton" to a spoken answer, also on a wrong position', () => {
    const spoken = reveal(giveAnswer(started, 'p2', 0, { title: '', artist: '', mode: 'voice' }));
    const given = judgeAnswer(spoken, true);

    expect(given.table.turn).toMatchObject({ outcome: 'wrong' });
    expect(tokensOf(given, 'p2')).toBe(3);
    expect(given.table.turn.answer).toMatchObject({ verdict: 'given', tokenGranted: true });
  });

  it('gives nothing when the host says "Nie"', () => {
    const none = judgeAnswer(reveal(giveAnswer(started, 'p2', 1, { title: 'x', artist: 'y' })), false);

    expect(tokensOf(none, 'p2')).toBe(2);
    expect(none.table.turn.answer).toMatchObject({ verdict: 'none', tokenGranted: false });
  });

  it('does not exceed 5 when the host gives the token', () => {
    const given = judgeAnswer(
      reveal(giveAnswer(withPlayer(started, 'p2', { tokens: 5 }), 'p2', 1, { title: 'x', artist: 'y' })),
      true,
    );

    expect(tokensOf(given, 'p2')).toBe(5);
    expect(given.table.turn.answer).toMatchObject({ verdict: 'given', tokenGranted: false });
  });

  it('decides once: a verdict is refused when the app accepted the answer or the host decided already', () => {
    const accepted = reveal(giveAnswer(started, 'p2', 1, right));
    const decided = judgeAnswer(reveal(giveAnswer(started, 'p2', 1)), true);

    expect(refusal(() => judgeAnswer(accepted, false))).toBe('verdict-decided');
    expect(refusal(() => judgeAnswer(decided, false))).toBe('verdict-decided');
  });

  it.each<[string, () => PlayingGame]>([
    ['the player did not say TAK', () => reveal(giveUp(confirmSelection(started, 'p2', 1)))],
    ['the host said "Nie"', () => judgeAnswer(reveal(giveAnswer(started, 'p2', 1)), false)],
  ])('lets the host give the Token later, once: %s', (_case, withNoToken) => {
    const none = withNoToken();
    const given = judgeAnswer(none, true);

    expect(none.table.turn.answer).toMatchObject({ verdict: 'none' });
    expect(tokensOf(given, 'p2')).toBe(3);
    expect(given.table.turn.answer).toMatchObject({ verdict: 'given', tokenGranted: true });
    expect(refusal(() => judgeAnswer(given, true))).toBe('verdict-decided');
    expect(refusal(() => judgeAnswer(none, false))).toBe('verdict-decided');
    expect(tokensOf(undoLast(recordUndo(none, 'verdict', 'p2', given), 0), 'p2')).toBe(2);
  });

  it('refuses a verdict before the reveal and for a turn without an answer', () => {
    expect(refusal(() => judgeAnswer(giveAnswer(started, 'p2', 1, right), true))).toBe('not-revealed');
    const dropped = withTurn(started, endedTurn(started.table.turn, 'timeout'));
    expect(refusal(() => judgeAnswer(dropped, true))).toBe('no-answer');
    expect(refusal(() => judgeAnswer(playingGame(newGame()), true))).toBe('not-playing');
  });
});
