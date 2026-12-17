import { STEAL_MS, UNDO_LIMIT } from '../../shared/game';
import { HttpError } from '../core';
import { restart } from './ending';
import { disableSong, removePlayer, setPaused } from './hostActions';
import { joinLobby } from './lobby';
import { skip, trade } from './spend';
import { newGame, type Card, type GameState } from './state';
import { claimSteal, finishSteal, startSteal, steal } from './steal';
import { type LockInAnswer, judgeAnswer, lockIn, next, reveal, skipUnavailable, start } from './turn';
import { keepDrawn, nextUndo, recordUndo, undoLast } from './undo';

const AT = '2026-12-07T18:00:00.000Z';
const NOW = 1_000_000;
const FIRST = () => 0;
const card = (n: number, year: number): Card => ({
  trackId: `track-${n}`,
  title: `Song ${n}`,
  artist: `Artist ${n}`,
  year,
});
// Order p2, p3, p1. p2 (Ola) plays first with card 4 (1990) and holds 1980; deck: 5, 6, 7, 8, 9
const DECK = [card(1, 1980), card(2, 1970), card(3, 2000), card(4, 1990), card(5, 1960), card(6, 2010), card(7, 1985)];

/** Ola (p2) locks in a gap and the card is revealed at once. */
const playFor = (state: GameState, gap: number, typed?: LockInAnswer): GameState =>
  reveal(lockIn(state, 'p2', gap, typed));

/** Kasia (p1), Ola (p2, active), Tomek (p3), all with 3 tokens. */
const playing = (): GameState => {
  const lobby = ['Kasia', 'Ola', 'Tomek'].reduce((state, name, i) => {
    const result = joinLobby(state, { name, id: `p${i + 1}`, token: `t${i + 1}`, joinedAt: AT });

    if (!result.ok) {
      throw new Error(result.error);
    }

    return result.state;
  }, newGame());
  const started = start(lobby, { cards: DECK, editions: [], random: FIRST });

  return { ...started, players: started.players.map((player) => ({ ...player, tokens: 3 })) };
};

/** The game without its undo stack: what "exactly as before" compares. */
const bare = (state: GameState): GameState => ({ ...state, undo: [] });
/** Same, and without the trade notice: an undo keeps it on purpose (see the last test). */
const withoutNotice = (state: GameState): GameState => ({
  ...bare(state),
  table: state.table && { ...state.table, lastTrade: null },
});

const refusal = (rule: () => unknown): string => {
  try {
    rule();
  } catch (error) {
    if (error instanceof HttpError) {
      return error.message;
    }

    throw error;
  }

  throw new Error('not refused');
};

describe('undo: each move, then undo, gives the state from before', () => {
  const wrongGap = 0;

  it('the lock-in (with the window it opens)', () => {
    const before = playing();
    const after = recordUndo(before, 'lock-in', 'p2', startSteal(lockIn(before, 'p2', wrongGap), NOW));

    expect(after.table!.turn.step).toBe('stealing');
    expect(nextUndo(after)).toEqual({ move: 'lock-in', player: 'Ola', depth: 1 });
    expect(bare(undoLast(after, NOW))).toEqual(bare(before));
  });

  it('the reveal when the window closes, with a full window back', () => {
    const open = startSteal(lockIn(playing(), 'p2', 1), NOW);
    const revealed = recordUndo(open, 'reveal', 'p2', finishSteal(open, NOW + STEAL_MS));

    expect(revealed.table!.turn.step).toBe('revealed');
    const restored = undoLast(revealed, NOW + 50_000);
    expect(restored.table!.turn).toMatchObject({ step: 'stealing', stealEndsAt: NOW + 50_000 + STEAL_MS });
    expect(bare(restored).players).toEqual(open.players);
    expect(restored.table!.discard).toEqual(open.table!.discard);
  });

  it('a reveal', () => {
    const before = playing();
    const after = recordUndo(before, 'reveal', 'p2', playFor(before, 1));

    expect(after.players[1].timeline).toHaveLength(2);
    expect(bare(undoLast(after, NOW))).toEqual(bare(before));
  });

  it('the answer verdict (the token goes away and the verdict is open again)', () => {
    const before = playFor(playing(), 1, { title: '', artist: '', mode: 'voice' });
    const after = recordUndo(before, 'answer', 'p2', judgeAnswer(before, true));
    const tokens = (state: GameState) => state.players[1].tokens;

    expect(after.table!.turn.answer).toMatchObject({ verdict: 'given', tokenGranted: true });
    expect(tokens(after)).toBe(tokens(before) + 1);
    const undone = undoLast(after, NOW);
    expect(undone.table!.turn.answer?.verdict).toBe('pending');
    expect(tokens(undone)).toBe(tokens(before));
    expect(bare(undone)).toEqual(bare(before));
  });

  it('skip (token and card come back, the new card goes back to the deck)', () => {
    const before = playing();
    const after = recordUndo(before, 'skip', 'p2', skip(before, 'p2'));

    expect(after.table!.turn.card).toEqual(DECK[4]);
    expect(bare(undoLast(after, NOW))).toEqual(bare(before));
  });

  it('keeps the queue of the deck loader as it is now: the cards it moved into the deck are not queued again', () => {
    const queued = playing();
    const before = { ...queued, table: { ...queued.table!, upcoming: ['a', 'b'] } };
    const after = recordUndo(before, 'skip', 'p2', skip(before, 'p2'));
    // The loader then moved `a` into the deck
    const loaded = { ...after, table: { ...after.table!, upcoming: ['b'] } };
    expect(undoLast(loaded, NOW).table!.upcoming).toEqual(['b']);
  });

  it('disable (the card and the player come back, the new card goes back to the deck)', () => {
    const before = playing();
    const after = recordUndo(before, 'disable', null, disableSong(before));

    expect(after.table!.turn.card).toEqual(DECK[4]);
    expect(after.players).toEqual(before.players);
    expect(bare(undoLast(after, NOW))).toEqual(bare(before));
  });

  it('trade (the card leaves the timeline, the tokens come back)', () => {
    const before = playing();
    const after = recordUndo(before, 'trade', 'p1', trade(before, 'p1'));

    expect(after.players[0].timeline).toHaveLength(2);
    expect(bare(undoLast(after, NOW))).toEqual(bare(before));
  });

  it('steal (the token comes back, the pick is gone)', () => {
    const open = startSteal(lockIn(playing(), 'p2', wrongGap), NOW);
    const after = recordUndo(open, 'steal', 'p1', steal(claimSteal(open, 'p1', NOW + 500), 'p1', 1, NOW + 1_000));

    expect(after.players[0].tokens).toBe(2);
    const restored = undoLast(after, NOW + 2_000);
    expect(restored.players).toEqual(open.players);
    expect(restored.table!.turn.steals).toEqual([]);
  });

  it('"Next" (the player, the round and the deck)', () => {
    const revealed = playFor(playing(), 1);
    const after = recordUndo(revealed, 'next', null, next(revealed));

    expect(after.table!.turn.playerId).toBe('p3');
    expect(nextUndo(after)).toEqual({ move: 'next', player: null, depth: 1 });
    expect(bare(undoLast(after, NOW))).toEqual(bare(revealed));
  });

  it('"Next" that ends the game: back to the revealed turn', () => {
    const revealed = { ...playFor(playing(), 1), table: { ...playFor(playing(), 1).table!, deck: [] } };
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
    const s3 = recordUndo(s2, 'lock-in', 'p2', startSteal(lockIn(s2, 'p2', 0), NOW));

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

  it('is empty after Start and after "Zagraj jeszcze raz"', () => {
    const s = recordUndo(playing(), 'trade', 'p1', trade(playing(), 'p1'));
    expect(s.undo).toHaveLength(1);

    const ended = { ...s, phase: 'ended' as const };
    const lobby = restart(ended);
    expect(lobby.undo).toEqual([]);
    const result = joinLobby(lobby, { name: 'X', id: 'p9', token: 't9', joinedAt: AT });

    if (!result.ok) {
      throw new Error(result.error);
    }

    expect(start(result.state, { cards: DECK, editions: [], random: FIRST }).undo).toEqual([]);
  });

  it('is cleared when a player is removed or joins late, so nobody comes back or vanishes', () => {
    const s = recordUndo(playing(), 'trade', 'p1', trade(playing(), 'p1'));

    expect(removePlayer(s, 'p3').undo).toEqual([]);
    const late = joinLobby(s, { name: 'Zuza', id: 'p9', token: 't9', joinedAt: AT });
    expect(late.ok && late.state.undo).toEqual([]);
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

  it('takes the trade notice back with the trade, so the TV can hide it', () => {
    const s0 = playing();
    const s1 = recordUndo(s0, 'trade', 'p1', trade(s0, 'p1'));

    expect(s1.table!.lastTrade).not.toBeNull();
    expect(undoLast(s1, NOW).table!.lastTrade).toBeNull();
  });

  it('refuses a step other than the one the host confirmed (stale-undo)', () => {
    const s0 = playing();
    const s1 = recordUndo(s0, 'trade', 'p1', trade(s0, 'p1'));
    const s2 = recordUndo(s1, 'skip', 'p2', skip(s1, 'p2'));

    expect(refusal(() => undoLast(s2, NOW, { move: 'trade', depth: 1 }))).toBe('stale-undo');
    expect(refusal(() => undoLast(s2, NOW, { move: 'skip', depth: 1 }))).toBe('stale-undo');
    expect(undoLast(s2, NOW, { move: 'skip', depth: 2 }).undo).toHaveLength(1);
  });

  it('puts back the card an unplayable song was swapped for (skipUnavailable after the move)', () => {
    const before = playing();
    const moved = recordUndo(before, 'skip', 'p2', skip(before, 'p2'));
    const unplayable = moved.table!.turn.card;
    const swapped = keepDrawn(moved, skipUnavailable(moved, unplayable.trackId));

    expect(swapped.table!.turn.card).not.toEqual(unplayable);
    expect(swapped.table!.discard).toContainEqual(unplayable);
    const restored = undoLast(swapped, NOW);
    expect(restored.table!.deck).toEqual(before.table!.deck);
    expect(bare(restored)).toEqual(bare(before));
  });
});
