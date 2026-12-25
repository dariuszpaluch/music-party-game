import { JOINED_AT, card, join, lobby, refusal, runningGame, withPlayer } from '../testing/gameFixtures';
import { nextDeadline, settleClock, settleGame } from './clock';
import { setPaused } from './hostActions';
import { joinLobby } from './lobby';
import { playMove } from './move';
import { next } from './nextTurn';
import { removePlayer } from './removal';
import type { GameState, PlayingGame } from './state';
import { claimSteal, thiefTimeout } from './steal';
import { playingGame } from './table';
import { judgeAnswer, giveAnswer, reveal, confirmSelection } from './turn';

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

describe('removePlayer', () => {
  it('takes a player out of the lobby and remembers the Player key', () => {
    const state = removePlayer(lobby('Kasia', 'Ola'), 'p1');

    expect(state.players.map(({ id }) => id)).toEqual(['p2']);
    expect(state.removed).toEqual([{ id: 'p1', playerKey: 't1' }]);
  });

  it('frees the name of a removed player', () => {
    const state = removePlayer(lobby('Kasia'), 'p1');

    expect(joinLobby(state, { name: 'Kasia', id: 'x', playerKey: 'x', joinedAt: JOINED_AT }).ok).toBe(true);
  });

  it('refuses an unknown player', () => {
    expect(refusal(() => removePlayer(lobby('Kasia'), 'nope'))).toBe('no-player');
  });

  it('removes a player who is not active: leaves the order, the cards are dropped, the turn stays', () => {
    const state = playing('Kasia', 'Ola', 'Tomek');
    const after = removePlayer(state, 'p1');

    expect(after.table?.order).toEqual(['p2', 'p3']);
    expect(after.table?.turn).toBe(state.table?.turn);
    expect(after.table?.turnIndex).toBe(0);
    expect(after.players.map(({ id }) => id)).toEqual(['p2', 'p3']);
    expect(after.table?.droppedCards).toEqual([DECK[2]]);
  });

  it('moves the pointer back when a player before it is removed', () => {
    const second = next(reveal(giveAnswer(playing('Kasia', 'Ola', 'Tomek'), 'p2', 0)));
    const after = removePlayer(second, 'p2');

    expect(after.table).toMatchObject({ order: ['p3', 'p1'], turnIndex: 0 });
    expect(after.table?.turn.playerId).toBe('p3');
  });

  it('starts the next turn at once, with a new card, when the active player is removed', () => {
    const state = playing('Kasia', 'Ola', 'Tomek');
    const after = removePlayer(state, 'p2');

    expect(after.table?.order).toEqual(['p3', 'p1']);
    expect(after.table?.turn).toMatchObject({ playerId: 'p3', step: 'placing', position: null });
    expect(after.table?.turn.card).toEqual(DECK[4]);
    expect(after.table?.droppedCards).toEqual([DECK[0], DECK[3]]);
    expect(after.table?.round).toBe(1);
  });

  it('starts a new round with the players with a Turn skip when the last player of the order is removed', () => {
    const withTurnSkip = join(next(reveal(giveAnswer(playing('Kasia', 'Ola'), 'p2', 0))), 'Tomek');
    const after = removePlayer(withTurnSkip, 'p1');

    expect(after.table).toMatchObject({ order: ['p2', 'p3'], turnSkip: [], round: 2, turnIndex: 0 });
    expect(after.table?.turn.playerId).toBe('p2');
  });

  it('ends a pause when the active player is removed: a new song starts', () => {
    const after = removePlayer(setPaused(playing('Kasia', 'Ola'), true), 'p2');

    expect(after.table?.paused).toBe(false);
  });

  it('does not drop a card twice when the active player is removed after a right reveal', () => {
    const revealed = reveal(giveAnswer(playing('Kasia', 'Ola', 'Tomek'), 'p2', 1));
    const after = removePlayer(revealed, 'p2');

    expect(after.table?.droppedCards).toEqual([DECK[0], DECK[3]]);
  });

  it('closes the ask step when the active player is removed and nobody can play', () => {
    const asking = confirmSelection(playing('Kasia'), 'p1', 0);
    expect(asking.table.turn).toMatchObject({ ask: 'open' });
    const after = removePlayer(asking, 'p1');

    expect(after.table?.turn).toMatchObject({ step: 'revealed', outcome: 'ended', ask: null, clock: null });
  });

  it('keeps the game with no active turn when the last player is removed', () => {
    const state = playing('Kasia');
    const after = removePlayer(state, 'p1');

    expect(after.players).toEqual([]);
    expect(after.table).toMatchObject({ order: [] });
    expect(after.table?.turn).toMatchObject({ step: 'revealed', outcome: 'ended' });
    expect(refusal(() => next(playingGame(after)))).toBe('no-players');
  });

  it('leaves no clock when the last player is removed, also from a paused game', () => {
    const NOW = 1_000;
    const running = settleClock(judgeAnswer(reveal(giveAnswer(playing('Kasia'), 'p1', 0)), false), NOW);
    expect(running.table?.turn.clock?.name).toBe('autoAdvance');
    const paused = setPaused(running, true, NOW);

    for (const state of [running, paused]) {
      const after = settleClock(removePlayer(state, 'p1'), NOW);

      expect(after.table).toMatchObject({ paused: false });
      expect(after.table?.turn.clock).toBeNull();
      expect(nextDeadline(after)).toBeNull();
    }
  });

  it('lets "Next" go on with a player with a Turn skip after the last player was removed', () => {
    const empty = removePlayer(playing('Kasia'), 'p1');
    const after = next(playingGame(join(empty, 'Ola', 2)));

    expect(after.table).toMatchObject({ order: ['p2'], turnSkip: [], round: 2 });
    expect(after.table?.turn).toMatchObject({ playerId: 'p2', step: 'placing' });
  });

  it('removes a player with a Turn skip', () => {
    const withTurnSkip = join(playing('Kasia', 'Ola'), 'Tomek');
    const after = removePlayer(withTurnSkip, 'p3');

    expect(after.table?.turnSkip).toEqual([]);
    expect(after.table?.order).toEqual(['p2', 'p1']);
    expect(after.table?.droppedCards).toHaveLength(1);
  });

  it('goes on as "Next" does, and leaves the Turn ended when the game ends (the rules of the end: ending.test.ts)', () => {
    const state = runningGame(lobby('Kasia', 'Ola'), DECK.slice(0, 3));
    const after = removePlayer(state, 'p2');

    expect(after.phase).toBe('ended');
    expect(after.table?.turn).toMatchObject({ step: 'revealed', outcome: 'ended', clock: null });
  });

  it('refuses to remove a player after the game has ended', () => {
    const state = runningGame(lobby('Kasia', 'Ola'), DECK.slice(0, 3));
    const ended = removePlayer(state, 'p2');

    expect(refusal(() => removePlayer(ended, 'p1'))).toBe('not-playing');
  });
});

describe('removePlayer in the Steal window', () => {
  const NOW = 1_000;
  const window = (state = playing('Kasia', 'Ola', 'Tomek')): PlayingGame =>
    playingGame(
      playMove(
        state,
        { kind: 'answer', playerId: 'p2', position: 1, answer: { title: '', artist: '' }, by: 'player' },
        NOW,
      ),
    );
  const pass = (state: PlayingGame, playerId: string): PlayingGame =>
    playingGame(playMove(state, { kind: 'pass', playerId }, NOW));
  const stepOf = (state: GameState) => settleGame(state, NOW).table?.turn.step;

  it('ends the window when the last player who can steal is removed', () => {
    const after = settleGame(removePlayer(pass(window(), 'p1'), 'p3'), NOW);

    expect(after.table?.turn).toMatchObject({ playerId: 'p2', step: 'revealed', outcome: 'right' });
    expect(after.undo).toEqual([]);
  });

  it('ends the window when the removed player is a Phoneless player, the last one with a Token', () => {
    const phoneless = withPlayer(playing('Kasia', 'Ola', 'Tomek'), 'p3', {
      phone: false,
    });

    expect(stepOf(removePlayer(pass(window(phoneless), 'p1'), 'p3'))).toBe('revealed');
  });

  it('keeps the window open while another player can steal', () => {
    expect(stepOf(removePlayer(window(), 'p3'))).toBe('stealing');
  });

  it('ends the window when the Thief is removed while selecting: nobody else may steal in it', () => {
    expect(stepOf(removePlayer(claimSteal(window(), 'p1', NOW), 'p1'))).toBe('revealed');
  });

  it('keeps the window of a selecting Thief when another player is removed', () => {
    expect(stepOf(removePlayer(claimSteal(window(), 'p1', NOW), 'p3'))).toBe('stealing');
  });

  it('ends the window of a Thief who is done when the last Phoneless player is removed', () => {
    const phoneless = withPlayer(playing('Kasia', 'Ola', 'Tomek'), 'p3', {
      phone: false,
    });
    const done = thiefTimeout(claimSteal(window(phoneless), 'p1', NOW), NOW);

    expect(stepOf(done)).toBe('stealing');
    expect(stepOf(removePlayer(done, 'p3'))).toBe('revealed');
  });

  it('waits for the end of a pause: the window ends at the resume', () => {
    const paused = settleGame(removePlayer(setPaused(pass(window(), 'p1'), true, NOW), 'p3'), NOW);

    expect(paused.table).toMatchObject({
      paused: true,
      turn: { step: 'stealing' },
    });
    expect(settleGame(setPaused(paused, false, NOW), NOW).table).toMatchObject({
      paused: false,
      turn: { step: 'revealed' },
    });
  });

  it('goes on with the window at the resume when a player who can steal joined in the pause', () => {
    const paused = removePlayer(setPaused(pass(window(), 'p1'), true, NOW), 'p3');

    expect(stepOf(setPaused(join(paused, 'Ala'), false, NOW))).toBe('stealing');
  });
});
