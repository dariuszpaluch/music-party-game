import { card, lobby, runningGame } from '../testing/gameFixtures';
import { setCover, setDuration, setProblem, skipUnavailable } from './musicResults';
import { giveAnswer, reveal } from './turn';

describe('song problems and the cover', () => {
  const DECK = [card(1, 1977), card(2, 1983), card(3, 1992), card(4, 2018), card(5, 1990), card(6, 1975)];
  const started = runningGame(lobby('Kasia', 'Ola'), DECK);

  it('skips a song Spotify cannot play: the card is dropped and the same player gets the next one, free', () => {
    const skipped = skipUnavailable(setProblem(started, 'song-3', 'speaker-offline'), 'song-3');

    expect(skipped.table!.turn).toMatchObject({
      playerId: 'p2',
      card: card(4, 2018),
      step: 'placing',
      problem: null,
    });
    expect(skipped.table!.droppedCards).toEqual([card(3, 1992)]);
    expect(skipped.table!.deck).toEqual([card(5, 1990), card(6, 1975)]);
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
