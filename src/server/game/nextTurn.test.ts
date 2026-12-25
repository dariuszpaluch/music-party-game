import { card, join, lobby, refusal, runningGame, withPlayer } from '../testing/gameFixtures';
import { next, startNextTurn, whoComesNext } from './nextTurn';
import type { GameState, StartedGame } from './state';
import { playingGame } from './table';
import { giveAnswer, reveal } from './turn';

const DECK = [card(1, 1977), card(2, 1983), card(3, 1992), card(4, 2018), card(5, 1990), card(6, 1975)];
const LONG_DECK = [...DECK, card(7, 2001), card(8, 1969)];

describe('the next Turn', () => {
  const revealed = reveal(giveAnswer(runningGame(lobby('Kasia', 'Ola'), DECK), 'p2', 1));

  it('tells who plays next and with which card, and changes nothing', () => {
    const copy = structuredClone(revealed);
    const coming = whoComesNext(revealed, revealed.table, 1);
    const after = startNextTurn(revealed, revealed.table, 1);

    expect(coming).toMatchObject({ kind: 'turn', playerId: 'p1' });
    expect(after.table.turn.card).toEqual(card(4, 2018));
    expect(revealed).toEqual(copy);
  });

  it('starts that Turn', () => {
    const after = startNextTurn(revealed, revealed.table, 1);

    expect(after.table).toMatchObject({ turnIndex: 1, deck: DECK.slice(4) });
    expect(after.table.turn).toMatchObject({ playerId: 'p1', card: card(4, 2018), step: 'placing' });
  });

  it('tells that the game ends when no card is left, and ends it', () => {
    const empty = { ...revealed.table, deck: [] };

    expect(whoComesNext(revealed, empty, 1)).toEqual({ kind: 'end' });
    expect(startNextTurn(revealed, empty, 1).phase).toBe('ended');
  });

  it('tells that nobody can play, and refuses to start a Turn', () => {
    const nobody = { ...revealed.table, order: [], turnSkip: [] };

    expect(whoComesNext(revealed, nobody, 0)).toEqual({ kind: 'nobody' });
    expect(refusal(() => startNextTurn(revealed, nobody, 0))).toBe('no-players');
  });

  it('asks for no Card when nobody can play or the game ends at the target, although the next Card still loads', () => {
    const loading = { ...revealed.table, deck: [], upcoming: ['song-9'] };
    const atTarget = withPlayer({ ...revealed, table: { ...loading, target: 5 } }, 'p2', {
      timeline: LONG_DECK.slice(0, 5),
    });

    expect(refusal(() => startNextTurn(revealed, { ...loading, order: [], turnSkip: [] }, 0))).toBe('no-players');
    expect(startNextTurn(atTarget, loading, loading.order.length)).toMatchObject({
      phase: 'ended',
      table: { upcoming: ['song-9'] },
    });
  });

  it('gives the next player a new card on "Next", and a new round after the last player', () => {
    const started = runningGame(lobby('Kasia', 'Ola', 'Tomek'), DECK);
    const timelineOf = (state: GameState, id: string) => state.players.find((p) => p.id === id)!.timeline;

    const second = next(reveal(giveAnswer(started, 'p2', 1)));
    expect(second.table).toMatchObject({ turnIndex: 1, round: 1 });
    expect(second.table.turn).toMatchObject({ playerId: 'p3', card: card(5, 1990), step: 'placing', position: null });

    const third = next(reveal(giveAnswer(playingGame(second), 'p3', 0)));
    expect(third.table.turn).toMatchObject({ playerId: 'p1', card: card(6, 1975) });
    expect(timelineOf(third, 'p3')).toEqual([card(2, 1983)]);
    expect(third.table.droppedCards).toEqual([card(5, 1990)]);

    const revealedThird = reveal(giveAnswer(playingGame(third), 'p1', 0));
    expect(timelineOf(revealedThird, 'p1')).toEqual([card(6, 1975), card(3, 1992)]);
    expect(next(revealedThird).phase).toBe('ended');
    const longer = runningGame(lobby('Kasia', 'Ola', 'Tomek'), [...DECK, card(7, 2001)]);
    const round2 = [0, 1, 2].reduce<StartedGame>(
      (state) => next(reveal(giveAnswer(playingGame(state), state.table.turn.playerId, 0))),
      longer,
    );
    expect(round2.table).toMatchObject({ turnIndex: 0, round: 2, turn: { playerId: 'p2', card: card(7, 2001) } });
  });

  it('puts a player with a Turn skip at the end of the order when "Next" wraps past the last player', () => {
    const withTurnSkip = join(runningGame(lobby('Kasia', 'Ola'), LONG_DECK), 'Tomek');
    const second = next(reveal(giveAnswer(playingGame(withTurnSkip), 'p2', 0)));

    expect(second.table).toMatchObject({ order: ['p2', 'p1'], turnSkip: ['p3'], round: 1 });
    const third = next(reveal(giveAnswer(playingGame(second), 'p1', 0)));

    expect(third.table).toMatchObject({ order: ['p2', 'p1', 'p3'], turnSkip: [], round: 2, turnIndex: 0 });
    expect(third.table?.turn.playerId).toBe('p2');
  });

  it('lets a player who had a Turn skip play after the others in the next round', () => {
    const withTurnSkip = join(runningGame(lobby('Kasia', 'Ola'), LONG_DECK), 'Tomek');
    const round2 = [0, 1].reduce<StartedGame>(
      (state, i) => next(reveal(giveAnswer(playingGame(state), state.table.order[i], 0))),
      playingGame(withTurnSkip),
    );
    const third = next(reveal(giveAnswer(playingGame(round2), 'p2', 0)));
    const fourth = next(reveal(giveAnswer(playingGame(third), 'p1', 0)));

    expect(fourth.table?.turn.playerId).toBe('p3');
  });
});
