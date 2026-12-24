import { card, lobby, runningGame } from '../testing/gameFixtures';
import { finishGame } from './ending';
import { setCover, setDuration, setProblem, skipUnavailable } from './musicResults';
import { playingGame, withTurn } from './table';
import { giveAnswer, reveal } from './turn';

describe('song problems and the cover', () => {
  const DECK = [card(1, 1977), card(2, 1983), card(3, 1992), card(4, 2018), card(5, 1990), card(6, 1975)];
  const started = runningGame(lobby('Kasia', 'Ola'), DECK);

  it('skips a song Spotify cannot play: the card is dropped and the same player gets the next one, free', () => {
    const skipped = skipUnavailable(withTurn(started, { ...started.table.turn, problem: 'speaker-offline' }), 'song-3');

    expect(skipped.table.turn).toMatchObject({
      playerId: 'p2',
      card: card(4, 2018),
      step: 'placing',
      problem: null,
    });
    expect(skipped.table.droppedCards).toEqual([card(3, 1992)]);
    expect(skipped.table.deck).toEqual([card(5, 1990), card(6, 1975)]);
    expect(skipped.table.turnIndex).toBe(0);
  });

  it('ignores a music result for a card that is not the current one any more', () => {
    expect(skipUnavailable(started, 'song-1')).toBe(started);
    expect(setProblem(started, 'song-1', 'failed')).toBe(started);
    expect(setDuration(started, 'song-1', 225_000)).toBe(started);
    expect(setCover(started, 'song-1', 'https://i.scdn.co/x')).toBe(started);
  });

  it('ignores a music result that comes after the end of the game', () => {
    const ended = finishGame(reveal(giveAnswer(started, 'p2', 0)));

    expect(setProblem(ended, 'song-3', 'failed')).toBe(ended);
    expect(setDuration(ended, 'song-3', 225_000)).toBe(ended);
    expect(setCover(ended, 'song-3', 'https://i.scdn.co/x')).toBe(ended);
  });

  it('keeps the card and shows the problem when the deck has no card left to swap in', () => {
    const lastCard = runningGame(lobby('Kasia', 'Ola'), DECK.slice(0, 3));

    const stuck = skipUnavailable(lastCard, 'song-3');

    expect(stuck.table.turn).toMatchObject({ card: card(3, 1992), problem: 'song-unavailable' });
  });

  it('keeps the card and shows the problem when the Answer is already given', () => {
    const revealed = reveal(giveAnswer(started, 'p2', 0));

    expect(skipUnavailable(revealed, 'song-3')).toEqual(setProblem(revealed, 'song-3', 'song-unavailable'));
  });

  it('records why the song does not play and clears it', () => {
    const failing = playingGame(setProblem(started, 'song-3', 'speaker-offline'));
    expect(failing.table.turn.problem).toBe('speaker-offline');
    expect(playingGame(setProblem(failing, 'song-3', null)).table.turn.problem).toBeNull();
  });

  it('adds the cover only after the reveal', () => {
    expect(setCover(started, 'song-3', 'https://i.scdn.co/x')).toBe(started);
    const revealed = reveal(giveAnswer(started, 'p2', 0));
    expect(playingGame(setCover(revealed, 'song-3', 'https://i.scdn.co/x')).table.turn).toMatchObject({
      cover: 'https://i.scdn.co/x',
    });
  });
});
