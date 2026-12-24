import { STEAL_MS, UNDO_LIMIT } from '../../shared/game';
import { card, join, lobby, refusal, runningGame } from '../testing/gameFixtures';
import { endGame, finishGame } from './ending';
import { omitSong, setPaused } from './hostActions';
import { playMove } from './move';
import { setDuration, setProblem, skipUnavailable } from './musicResults';
import { next } from './nextTurn';
import { removePlayer } from './removal';
import { skip, trade } from './spend';
import type { PlayingGame } from './state';
import { claimSteal, finishSteal, steal } from './steal';
import { playingGame, withTurn } from './table';
import { type GivenAnswer, judgeAnswer, giveAnswer, reveal } from './turn';
import { keepDrawn, nextUndo, recordUndo, undoLast } from './undo';

const NOW = 1_000_000;
const DECK = [card(1, 1980), card(2, 1970), card(3, 2000), card(4, 1990), card(5, 1960), card(6, 2010), card(7, 1985)];

const playFor = (state: PlayingGame, position: number, typed?: GivenAnswer): PlayingGame =>
  reveal(giveAnswer(state, 'p2', position, typed));
const answered = (state: PlayingGame, position: number): PlayingGame =>
  playingGame(
    playMove(state, { kind: 'answer', playerId: 'p2', position, answer: { title: '', artist: '' }, by: 'player' }, NOW),
  );

const playing = (): PlayingGame => {
  const started = runningGame(lobby('Kasia', 'Ola', 'Tomek'), DECK);

  return { ...started, players: started.players.map((player) => ({ ...player, tokens: 3 })) };
};

const bare = (state: PlayingGame): PlayingGame => ({ ...state, undo: [] });
const withoutNotice = (state: PlayingGame): PlayingGame => ({
  ...bare(state),
  table: state.table && { ...state.table, lastTrade: null },
});

describe('undo: each move, then undo, gives the state from before', () => {
  const wrongPosition = 0;

  it('the Answer (with the window it opens)', () => {
    const before = playing();
    const after = answered(before, wrongPosition);

    expect(after.table.turn.step).toBe('stealing');
    expect(nextUndo(after)).toEqual({ move: 'answer', player: 'Ola', depth: 1 });
    expect(bare(undoLast(after, NOW))).toEqual(bare(before));
  });

  it('the reveal when the window closes, with a full window back', () => {
    const open = answered(playing(), 1);
    const revealed = recordUndo(open, 'reveal', 'p2', finishSteal(open, NOW + STEAL_MS));

    expect(revealed.table.turn.step).toBe('revealed');
    const restored = undoLast(revealed, NOW + 50_000);
    expect(restored.table.turn).toMatchObject({ step: 'stealing', stealWindow: { endsAt: NOW + 50_000 + STEAL_MS } });
    expect(bare(restored).players).toEqual(open.players);
    expect(restored.table.droppedCards).toEqual(open.table.droppedCards);
  });

  it('a reveal', () => {
    const before = playing();
    const after = recordUndo(before, 'reveal', 'p2', playFor(before, 1));

    expect(after.players[1].timeline).toHaveLength(2);
    expect(bare(undoLast(after, NOW))).toEqual(bare(before));
  });

  it('the Verdict (the token goes away and the Verdict is open again)', () => {
    const before = playFor(playing(), 1, { title: '', artist: '', mode: 'voice' });
    const after = recordUndo(before, 'verdict', 'p2', judgeAnswer(before, true));
    const tokens = (state: PlayingGame) => state.players[1].tokens;

    expect(after.table.turn.answer).toMatchObject({ verdict: 'given', tokenGranted: true });
    expect(tokens(after)).toBe(tokens(before) + 1);
    const undone = undoLast(after, NOW);
    expect(undone.table.turn.answer?.verdict).toBe('pending');
    expect(tokens(undone)).toBe(tokens(before));
    expect(bare(undone)).toEqual(bare(before));
  });

  it('skip (token and card come back, the new card goes back to the deck)', () => {
    const before = playing();
    const after = recordUndo(before, 'skip', 'p2', skip(before, 'p2'));

    expect(after.table.turn.card).toEqual(DECK[4]);
    expect(bare(undoLast(after, NOW))).toEqual(bare(before));
  });

  it('keeps the queue of the deck loader as it is now: the cards it moved into the deck are not queued again', () => {
    const queued = playing();
    const before = { ...queued, table: { ...queued.table, upcoming: ['a', 'b'] } };
    const after = recordUndo(before, 'skip', 'p2', skip(before, 'p2'));
    const loaded = { ...after, table: { ...after.table, upcoming: ['b'] } };
    expect(undoLast(loaded, NOW).table.upcoming).toEqual(['b']);
  });

  it('omit-song (the card and the player come back, the new card goes back to the deck)', () => {
    const before = playing();
    const after = recordUndo(before, 'omit-song', null, omitSong(before));

    expect(after.table.turn.card).toEqual(DECK[4]);
    expect(after.players).toEqual(before.players);
    expect(bare(undoLast(after, NOW))).toEqual(bare(before));
  });

  it('trade (the card leaves the timeline, the tokens come back)', () => {
    const before = playing();
    const after = recordUndo(before, 'trade', 'p1', trade(before, 'p1'));

    expect(after.players[0].timeline).toHaveLength(2);
    expect(bare(undoLast(after, NOW))).toEqual(bare(before));
  });

  it('steal (the token comes back, the Confirmed selection is gone)', () => {
    const open = answered(playing(), wrongPosition);
    const after = recordUndo(open, 'steal', 'p1', steal(claimSteal(open, 'p1', NOW + 500), 'p1', 1, NOW + 1_000));

    expect(after.players[0].tokens).toBe(2);
    const restored = undoLast(after, NOW + 2_000);
    expect(restored.players).toEqual(open.players);
    expect(restored.table.turn).toMatchObject({ steals: [] });
  });

  it('"Next" (the player, the round and the deck)', () => {
    const revealed = playFor(playing(), 1);
    const after = recordUndo(revealed, 'next', null, next(revealed));

    expect(after.table.turn.playerId).toBe('p3');
    expect(nextUndo(after)).toEqual({ move: 'next', player: null, depth: 1 });
    expect(bare(undoLast(after, NOW))).toEqual(bare(revealed));
  });

  it('"Next" that ends the game: back to the revealed turn', () => {
    const revealed = { ...playFor(playing(), 1), table: { ...playFor(playing(), 1).table, deck: [] } };
    const ended = recordUndo(revealed, 'next', null, next(revealed));

    expect(ended.phase).toBe('ended');
    expect(bare(undoLast(ended, NOW))).toEqual(bare(revealed));
  });
});

describe('undo: the stack', () => {
  it('goes back several moves in a row, newest first', () => {
    const s0 = playing();
    const s1 = recordUndo(s0, 'trade', 'p1', trade(s0, 'p1'));
    const s2 = recordUndo(s1, 'skip', 'p2', skip(s1, 'p2'));
    const s3 = answered(s2, 0);

    const back1 = undoLast(s3, NOW);
    const back2 = undoLast(back1, NOW);
    const back3 = undoLast(back2, NOW);

    expect(withoutNotice(back1)).toEqual(withoutNotice(s2));
    expect(withoutNotice(back2)).toEqual(withoutNotice(s1));
    expect(withoutNotice(back3)).toEqual(withoutNotice(s0));
    expect(refusal(() => undoLast(back3, NOW))).toBe('nothing-to-undo');
  });

  it('keeps only the last moves', () => {
    let state = { ...playing(), players: playing().players.map((p) => ({ ...p, tokens: 3 })) };

    for (let i = 0; i < UNDO_LIMIT + 5; i += 1) {
      state = recordUndo(state, 'steal', 'p1', { ...state, players: [...state.players] });
    }

    expect(state.undo).toHaveLength(UNDO_LIMIT);
  });

  it('is empty after Start and after End game', () => {
    const s = recordUndo(playing(), 'trade', 'p1', trade(playing(), 'p1'));
    expect(s.undo).toHaveLength(1);

    const ended = finishGame(s);
    const lobbyAgain = endGame(ended);
    expect(lobbyAgain.undo).toEqual([]);

    expect(runningGame(join(lobbyAgain, 'X'), DECK).undo).toEqual([]);
  });

  it('is cleared when a player is removed or joins a running game, so nobody comes back or vanishes', () => {
    const s = recordUndo(playing(), 'trade', 'p1', trade(playing(), 'p1'));

    expect(removePlayer(s, 'p3').undo).toEqual([]);
    expect(join(s, 'Zuza').undo).toEqual([]);
  });

  it('never brings back a removed player (the stack is gone, so there is nothing to restore)', () => {
    const s = recordUndo(playing(), 'trade', 'p1', trade(playing(), 'p1'));
    const left = removePlayer(s, 'p3');

    expect(refusal(() => undoLast(left, NOW))).toBe('nothing-to-undo');
    expect(left.players.map(({ id }) => id)).not.toContain('p3');
    expect(left.removed.map(({ id }) => id)).toEqual(['p3']);
  });

  it('is refused while paused, and a host action outside the list is not an undo step', () => {
    const s = recordUndo(playing(), 'trade', 'p1', trade(playing(), 'p1'));
    const paused = setPaused(s, true, NOW);

    expect(refusal(() => undoLast(paused, NOW))).toBe('paused');
    expect(paused.undo).toHaveLength(1);
  });

  it('keeps what the speaker last said about the same Song, so an old problem does not come back', () => {
    const state = playing();
    const failing = withTurn(state, { ...state.table.turn, problem: 'speaker-offline' });
    const opened = answered(failing, 0);
    const played = withTurn(opened, { ...opened.table.turn, problem: null, durationMs: 225_000 });

    expect(undoLast(played, NOW).table.turn).toMatchObject({ step: 'placing', problem: null, durationMs: 225_000 });
  });

  it('takes the trade notice back with the trade, so the TV can hide it', () => {
    const s0 = playing();
    const s1 = recordUndo(s0, 'trade', 'p1', trade(s0, 'p1'));

    expect(s1.table.lastTrade).not.toBeNull();
    expect(undoLast(s1, NOW).table.lastTrade).toBeNull();
  });

  it('refuses a step other than the one the host confirmed (stale-undo)', () => {
    const s0 = playing();
    const s1 = recordUndo(s0, 'trade', 'p1', trade(s0, 'p1'));
    const s2 = recordUndo(s1, 'skip', 'p2', skip(s1, 'p2'));

    expect(refusal(() => undoLast(s2, NOW, { move: 'trade', depth: 1 }))).toBe('stale-undo');
    expect(refusal(() => undoLast(s2, NOW, { move: 'skip', depth: 1 }))).toBe('stale-undo');
    expect(undoLast(s2, NOW, { move: 'skip', depth: 2 }).undo).toHaveLength(1);
  });

  it('keeps the music result of the Turn as it is now when the same song goes on', () => {
    const music = ({ table: { turn } }: PlayingGame) => ({ problem: turn.problem, durationMs: turn.durationMs });
    const silent = playingGame(setProblem(playing(), DECK[3].spotifyId, 'speaker-offline'));
    const played = setDuration(setProblem(answered(silent, 0), DECK[3].spotifyId, null), DECK[3].spotifyId, 225_000);
    const failedLater = setProblem(answered(playing(), 0), DECK[3].spotifyId, 'not-connected');

    expect(music(undoLast(played, NOW))).toEqual({ problem: null, durationMs: 225_000 });
    expect(music(undoLast(failedLater, NOW))).toEqual({ problem: 'not-connected', durationMs: null });
  });

  it('brings back the music result of the old song with the old song', () => {
    const before = playingGame(setProblem(playing(), DECK[3].spotifyId, 'speaker-offline'));
    const after = recordUndo(before, 'skip', 'p2', skip(before, 'p2'));

    expect(undoLast(after, NOW).table.turn.problem).toBe('speaker-offline');
  });

  it('puts back the card an unplayable song was swapped for (skipUnavailable after the move)', () => {
    const before = playing();
    const moved = recordUndo(before, 'skip', 'p2', skip(before, 'p2'));
    const unplayable = moved.table.turn.card;
    const swapped = keepDrawn(moved, skipUnavailable(moved, unplayable.spotifyId));

    expect(swapped.table.turn.card).not.toEqual(unplayable);
    expect(swapped.table.droppedCards).toContainEqual(unplayable);
    const restored = undoLast(swapped, NOW);
    expect(restored.table.deck).toEqual(before.table.deck);
    expect(bare(restored)).toEqual(bare(before));
  });
});
