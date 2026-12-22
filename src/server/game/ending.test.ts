import { finishGame, rankPlayers, endGame, setTarget, targetReached } from './ending';
import { removePlayer } from './hostActions';
import { joinLobby } from './lobby';
import { playMove } from './move';
import { Refusal } from './refusal';
import { skip, trade } from './spend';
import { newGame, type Card, type GameState, type Player } from './state';
import { claimSteal } from './steal';
import { giveAnswer, next, reveal, start } from './turn';
import { recordUndo, undoLast } from './undo';
import { tvView } from './views';

const AT = '2026-12-07T18:00:00.000Z';
const FIRST = () => 0;

const card = (n: number, year: number): Card => ({
  spotifyId: `song-${n}`,
  title: `Song ${n}`,
  artist: `Artist ${n}`,
  year,
});
const DECK = Array.from({ length: 30 }, (_, i) => card(i + 1, 1950 + i));

const lobby = (names: string[], target = 5): GameState =>
  names.reduce(
    (state, name, i) => {
      const result = joinLobby(state, { name, id: `p${i + 1}`, playerKey: `t${i + 1}`, joinedAt: AT });

      if (!result.ok) {
        throw new Error(result.error);
      }

      return result.state;
    },
    setTarget(newGame(), target),
  );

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

const play = (state: GameState): GameState => {
  const table = state.table!;
  const active = state.players.find(({ id }) => id === table.turn.playerId)!;

  return reveal(giveAnswer(state, active.id, active.timeline.length));
};

const score = (state: GameState, id: string, cards: number, tokens: number): GameState => ({
  ...state,
  players: state.players.map((player) =>
    player.id === id ? { ...player, tokens, timeline: DECK.slice(0, cards) } : player,
  ),
});

const player = (id: string, cards: number, tokens: number): Player => ({
  id,
  name: id,
  color: '#fff',
  avatar: 'avatar-1',
  playerKey: id,
  joinedAt: AT,
  phone: true,
  tokens,
  timeline: DECK.slice(0, cards),
  stats: { steals: 0, right: 0 },
});

describe('the target setting', () => {
  it('starts at 10 and takes 5 to 20 in the lobby', () => {
    expect(newGame().target).toBe(10);
    expect(setTarget(newGame(), 7).target).toBe(7);
    expect(setTarget(newGame(), 2).target).toBe(5);
    expect(setTarget(newGame(), 20).target).toBe(20);
    expect(setTarget(newGame(), 99).target).toBe(20);
  });

  it('goes into the game and cannot change during it', () => {
    const started = start(lobby(['Kasia', 'Ola'], 8), { cards: DECK, collections: [], random: FIRST });

    expect(started.table?.target).toBe(8);
    expect(refusal(() => setTarget(started, 6))).toBe('already-started');
  });
});

describe('the end of the round', () => {
  const started = start(lobby(['Kasia', 'Ola']), { cards: DECK, collections: [], random: FIRST });

  it('does not end the game in the middle of a round: a player at the target is not enough', () => {
    const first = play(score(started, 'p2', 5, 2));
    expect(targetReached(first)).toBe(true);

    const second = next(first);

    expect(second.phase).toBe('playing');
    expect(second.table?.turn.playerId).toBe('p1');
  });

  it('ends the game when the round wraps and someone is at the target', () => {
    const second = next(play(score(started, 'p2', 5, 2)));
    const ended = next(play(second));

    expect(ended.phase).toBe('ended');
    expect(ended.table?.round).toBe(1);
    expect(ended.result?.[0]).toEqual({ playerId: 'p2', place: 1 });
  });

  it('starts the next round when nobody is at the target', () => {
    const second = next(play(started));
    const third = next(play(second));

    expect(third.phase).toBe('playing');
    expect(third.table?.round).toBe(2);
  });

  it('counts the card of a Trade after the Reveal at the wrap', () => {
    const second = next(play(started));
    const wrong = reveal(giveAnswer(score(second, 'p1', 4, 3), 'p1', 0));
    const traded = trade(wrong, 'p1');

    expect(wrong.table?.turn.outcome).toBe('wrong');
    expect(next(wrong).phase).toBe('playing');
    expect(traded.players.find(({ id }) => id === 'p1')?.timeline).toEqual(DECK.slice(0, 5));
    expect(next(traded).phase).toBe('ended');
  });

  it('ends the game at "Next" when the deck is used up, even in the middle of a round', () => {
    const small = start(lobby(['Kasia', 'Ola', 'Tomek']), { cards: DECK.slice(0, 4), collections: [], random: FIRST });

    expect(next(play(small)).phase).toBe('ended');
  });

  it('tells the TV that Next ends the game when the deck is used up in the middle of a round', () => {
    const small = start(lobby(['Kasia', 'Ola', 'Tomek']), { cards: DECK.slice(0, 4), collections: [], random: FIRST });

    expect(tvView(play(small)).next).toEqual({ kind: 'end' });
  });

  it('refuses every turn action after the end', () => {
    const ended = finishGame(started);

    expect(refusal(() => next(ended))).toBe('not-playing');
    expect(refusal(() => trade(score(ended, 'p1', 1, 5), 'p1'))).toBe('not-playing');
    expect(refusal(() => skip(ended, 'p2'))).toBe('not-playing');
  });
});

describe('the tie-break', () => {
  const finishRound = (state: GameState): GameState => {
    let current = state;
    const round = current.table!.round;

    while (current.phase === 'playing' && current.table!.round === round) {
      current = next(play(current));
    }

    return current;
  };

  const tied = (cards = DECK) => {
    const started = start(lobby(['Kasia', 'Ola', 'Tomek']), { cards, collections: [], random: FIRST });

    return ['p1', 'p2'].reduce((state, id) => score(state, id, 4, 2), score(started, 'p3', 1, 2));
  };

  it('does not start when the leaders have the same cards but other tokens', () => {
    const state = score(tied(), 'p2', 4, 3);
    const ended = finishRound(state);

    expect(ended.phase).toBe('ended');
    expect(ended.result?.filter(({ place }) => place === 1)).toEqual([{ playerId: 'p2', place: 1 }]);
  });

  it('lets only the tied leaders play extra turns, again until one leads', () => {
    const second = finishRound(tied());

    expect(second.phase).toBe('playing');
    expect(second.table?.tieBreak?.slice().sort()).toEqual(['p1', 'p2']);
    expect(second.table?.round).toBe(2);

    const turns: string[] = [];
    let current = second;

    while (current.table?.round === 2) {
      turns.push(current.table.turn.playerId);
      current = next(play(current));
    }

    expect(turns.slice().sort()).toEqual(['p1', 'p2']);
    expect(current.table?.round).toBe(3);
    expect(current.table?.tieBreak?.slice().sort()).toEqual(['p1', 'p2']);

    const first = current.table!.turn.playerId;
    const afterFirst = next(play(current));
    const wrong = reveal(giveAnswer(afterFirst, afterFirst.table!.turn.playerId, 0));
    const ended = next(wrong);

    expect(ended.phase).toBe('ended');
    expect(ended.result?.find(({ place }) => place === 1)?.playerId).toBe(first);
    expect(ended.result?.filter(({ place }) => place === 1)).toHaveLength(1);
  });

  it('shows on the TV view and goes back with undo across the start of the tie-break', () => {
    let last = tied();

    for (let guard = 0; guard < 10 && last.table!.round === 1; guard += 1) {
      const revealed = play(last);
      const after = next(revealed);
      last = after.table!.round === 1 ? after : recordUndo(revealed, 'next', null, after);
    }

    expect(tvView(last).table?.tieBreak?.slice().sort()).toEqual(['p1', 'p2']);
    const back = undoLast(last, 0);
    expect(back.table?.round).toBe(1);
    expect(back.table?.tieBreak).toBeNull();
    expect(tvView(back).table?.tieBreak).toBeNull();
  });

  it('tells the TV that Next starts the tie-break with the first tied player, not the next player in the order', () => {
    const started = start(lobby(['Kasia', 'Ola', 'Tomek', 'Ala']), { cards: DECK, collections: [], random: FIRST });
    const scored = [
      ['p1', 5],
      ['p2', 5],
      ['p3', 1],
      ['p4', 1],
    ].reduce((current, [id, cards]) => score(current, id as string, cards as number, 2), started);
    const tomekFirstInOrder = { ...scored.table!, order: ['p3', 'p1', 'p2', 'p4'], turnIndex: 3 };
    const lastTurnOfRound = { ...tomekFirstInOrder, turn: { ...tomekFirstInOrder.turn, playerId: 'p4' } };
    const lastTurn = play({ ...scored, table: lastTurnOfRound });

    expect(tvView(lastTurn).next).toEqual({ kind: 'turn', playerId: 'p1' });
    expect(next(lastTurn).table).toMatchObject({ tieBreak: ['p1', 'p2'], turn: { playerId: 'p1' } });
  });

  describe('when players are removed during it', () => {
    const remove = (state: GameState, ...ids: string[]): GameState => ids.reduce(removePlayer, state);

    const stealByTomek = (state: GameState): GameState => {
      const answer = { title: '', artist: '' };
      const open = playMove(state, { kind: 'answer', playerId: 'p2', position: 0, answer, by: 'player' }, 0);

      return claimSteal(open, 'p3', 0);
    };

    it('goes on with the tied leader who stays', () => {
      const after = remove(finishRound(tied()), 'p2');

      expect(after.table).toMatchObject({ tieBreak: ['p1'], turn: { playerId: 'p1', step: 'placing' } });
    });

    it('ends the tie-break when all players are removed, and Next waits for a player', () => {
      const empty = remove(finishRound(tied()), 'p3', 'p1', 'p2');

      expect(tvView(empty)).toMatchObject({ phase: 'playing', table: { tieBreak: null }, next: { kind: 'nobody' } });
      expect(refusal(() => next(empty))).toBe('no-players');
    });

    it('gives Turns to a player who is added after all players are removed', () => {
      const empty = remove(finishRound(tied()), 'p3', 'p1', 'p2');
      const joined = joinLobby(empty, { name: 'Ala', id: 'p4', playerKey: 't4', joinedAt: AT });

      if (!joined.ok) {
        throw new Error(joined.error);
      }

      const first = next(joined.state);
      expect(first).toMatchObject({ phase: 'playing', table: { turn: { playerId: 'p4', step: 'placing' } } });

      const second = next(play(first));
      expect(second).toMatchObject({ phase: 'playing', table: { turn: { playerId: 'p4', step: 'placing' } } });
    });

    it.each([
      ['the placing step', (state: GameState) => state],
      ['the Steal window', stealByTomek],
      ['the Reveal', play],
    ])('plays on to the target with the others when the last tied leader is removed in %s', (_step, toStep) => {
      const oneLeader = remove(finishRound(tied()), 'p1');
      let current = remove(toStep(oneLeader), 'p2');

      expect(tvView(current).table).toMatchObject({ tieBreak: null, lastRound: false });

      const cardsAtTurn: number[] = [];

      while (current.phase === 'playing') {
        cardsAtTurn.push(current.players[0].timeline.length);
        current = next(play(current));
      }

      expect(cardsAtTurn).toEqual([2, 3, 4]);
      expect(current.result).toEqual([{ playerId: 'p3', place: 1 }]);
    });
  });

  it('keeps a shared place below 1st with no extra turns', () => {
    const started = start(lobby(['Kasia', 'Ola', 'Tomek', 'Ala']), { cards: DECK, collections: [], random: FIRST });
    const state = [
      ['p1', 4, 2],
      ['p2', 3, 2],
      ['p3', 1, 2],
      ['p4', 1, 2],
    ].reduce(
      (current, [id, cards, tokens]) => score(current, id as string, cards as number, tokens as number),
      started,
    );

    const ended = finishRound(state);

    expect(ended.phase).toBe('ended');
    expect(ended.result?.map(({ place }) => place)).toEqual([1, 2, 3, 3]);
  });

  it('shares 1st place when the deck runs out in the middle of a tie-break round', () => {
    const second = finishRound(tied(DECK.slice(0, 7)));
    expect(second.phase).toBe('playing');
    expect(second.table?.deck).toHaveLength(0);

    const ended = next(play(second));

    expect(ended.phase).toBe('ended');
    expect(
      ended.result
        ?.filter(({ place }) => place === 1)
        .map(({ playerId }) => playerId)
        .sort(),
    ).toEqual(['p1', 'p2']);
    expect(ended.result?.find(({ playerId }) => playerId === 'p3')?.place).toBe(3);
  });
});

describe('the ranking', () => {
  it('puts the player with most cards first', () => {
    const ranking = rankPlayers([player('a', 3, 5), player('b', 4, 0), player('c', 2, 2)]);

    expect(ranking).toEqual([
      { playerId: 'b', place: 1 },
      { playerId: 'a', place: 2 },
      { playerId: 'c', place: 3 },
    ]);
  });

  it('breaks a tie of cards with more tokens', () => {
    const ranking = rankPlayers([player('a', 5, 1), player('b', 5, 3)]);

    expect(ranking).toEqual([
      { playerId: 'b', place: 1 },
      { playerId: 'a', place: 2 },
    ]);
  });

  it('shares the place when cards and tokens are equal (1, 1, 3)', () => {
    const ranking = rankPlayers([player('a', 5, 2), player('b', 4, 4), player('c', 5, 2)]);

    expect(ranking).toEqual([
      { playerId: 'a', place: 1 },
      { playerId: 'c', place: 1 },
      { playerId: 'b', place: 3 },
    ]);
  });

  it('ranks the players who are left, not the removed ones', () => {
    const state = { ...lobby(['Kasia', 'Ola']), removed: [{ id: 'gone', playerKey: 'x' }] };

    expect(finishGame(state).result).toHaveLength(2);
  });
});

describe('endGame', () => {
  const ended = (() => {
    const started = start(lobby(['Kasia', 'Ola']), { cards: DECK, collections: ['fx-oldies'], random: FIRST });
    const last = score(play(started), 'p1', 6, 4);

    return finishGame({ ...last, removed: [{ id: 'gone', playerKey: 'x' }] });
  })();

  it('goes back to the lobby with the same players, fresh cards, tokens and stats, and the same target', () => {
    const lobbyAgain = endGame(ended);

    expect(lobbyAgain).toMatchObject({ phase: 'lobby', table: null, result: null, removed: [], target: 5 });
    expect(lobbyAgain.players.map(({ id }) => id)).toEqual(['p1', 'p2']);
    lobbyAgain.players.forEach((p) =>
      expect(p).toMatchObject({ tokens: 2, timeline: [], stats: { steals: 0, right: 0 } }),
    );
    expect(lobbyAgain.players[0].playerKey).toBe('t1');
  });

  it('can start the next game at once', () => {
    const again = start(endGame(ended), { cards: DECK, collections: [], random: FIRST });

    expect(again.phase).toBe('playing');
    expect(again.players.every((p) => p.timeline.length === 1)).toBe(true);
  });

  it('is refused in the lobby', () => {
    expect(refusal(() => endGame(lobby(['Kasia'])))).toBe('not-playing');
  });

  it('ends a running game too', () => {
    const playing = start(lobby(['Kasia', 'Ola']), { cards: DECK, collections: [], random: FIRST });

    expect(endGame(playing)).toMatchObject({ phase: 'lobby', table: null, result: null, undo: [] });
  });

  it('ends the Turn skip of a player', () => {
    const playing = start(lobby(['Kasia']), { cards: DECK, collections: [], random: FIRST });
    const joined = joinLobby(playing, { name: 'Ola', id: 'p2', playerKey: 't2', joinedAt: AT });

    if (!joined.ok) {
      throw new Error(joined.error);
    }

    expect(endGame(finishGame(joined.state)).players.map(({ id }) => id)).toEqual(['p1', 'p2']);
  });
});

describe('after the end', () => {
  it('adds a new player without a card, as in the lobby', () => {
    const ended = finishGame(start(lobby(['Kasia']), { cards: DECK, collections: [], random: FIRST }));
    const joined = joinLobby(ended, { name: 'Ola', id: 'p2', playerKey: 't2', joinedAt: AT });

    expect(joined.ok && joined.player.timeline).toEqual([]);
    expect(joined.ok && joined.state.table?.turnSkip).toEqual([]);
  });
});
