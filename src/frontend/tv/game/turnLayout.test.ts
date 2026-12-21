import type { AnswerView, RevealView } from '../../../shared/game';
import { cardSizeOf, revealLayoutOf } from './turnLayout';

describe('cardSizeOf with the Positions the host clicks', () => {
  it('keeps two rows of big cards on a tall screen, then two rows of middle cards', () => {
    expect(cardSizeOf(11, 'tall', 'positions')).toBe('md');
    expect(cardSizeOf(12, 'tall', 'positions')).toBe('sm');
    expect(cardSizeOf(18, 'tall', 'positions')).toBe('sm');
    expect(cardSizeOf(19, 'tall', 'positions')).toBe('xs');
  });

  it('fits one row of middle cards next to the host panel, then two rows of the smallest', () => {
    expect(cardSizeOf(3, 'mid', 'positions')).toBe('md');
    expect(cardSizeOf(4, 'mid', 'positions')).toBe('sm');
    expect(cardSizeOf(6, 'mid', 'positions')).toBe('sm');
    expect(cardSizeOf(7, 'mid', 'positions')).toBe('xxs');
    expect(cardSizeOf(5, 'low', 'positions')).toBe('sm');
    expect(cardSizeOf(6, 'low', 'positions')).toBe('xxs');
  });
});

describe('cardSizeOf on the reveal', () => {
  it('keeps two rows of big cards on a tall screen', () => {
    expect(cardSizeOf(16, 'tall', 'reveal')).toBe('md');
  });

  it('fits one row of middle cards on a laptop, then two rows of small ones under a song of two lines', () => {
    expect(cardSizeOf(5, 'mid', 'reveal')).toBe('md');
    expect(cardSizeOf(8, 'mid', 'reveal')).toBe('sm');
    expect(cardSizeOf(9, 'mid', 'reveal')).toBe('xs');
    expect(cardSizeOf(16, 'mid', 'reveal')).toBe('xs');
  });

  it('fits only one row of cards on a low screen, then two rows of the smallest', () => {
    expect(cardSizeOf(4, 'low', 'reveal')).toBe('md');
    expect(cardSizeOf(5, 'low', 'reveal')).toBe('sm');
    expect(cardSizeOf(7, 'low', 'reveal')).toBe('sm');
    expect(cardSizeOf(8, 'low', 'reveal')).toBe('xs');
    expect(cardSizeOf(9, 'low', 'reveal')).toBe('xxs');
  });

  it('with the steal result or a long answer fits one row of cards on a laptop, then the smallest', () => {
    expect(cardSizeOf(16, 'tall', 'tightReveal')).toBe('md');
    expect(cardSizeOf(5, 'mid', 'tightReveal')).toBe('md');
    expect(cardSizeOf(8, 'mid', 'tightReveal')).toBe('sm');
    expect(cardSizeOf(9, 'mid', 'tightReveal')).toBe('xs');
    expect(cardSizeOf(10, 'mid', 'tightReveal')).toBe('xxs');
  });

  it('with the steal result or a long answer fits one row of small cards on a low screen, then the smallest', () => {
    expect(cardSizeOf(2, 'low', 'tightReveal')).toBe('xs');
    expect(cardSizeOf(8, 'low', 'tightReveal')).toBe('xs');
    expect(cardSizeOf(9, 'low', 'tightReveal')).toBe('xxs');
  });
});

describe('revealLayoutOf', () => {
  const answerOf = (title: string, artist: string, verdict: AnswerView['verdict'] = 'pending'): AnswerView => ({
    title,
    artist,
    mode: 'type',
    verdict,
    tokenGranted: false,
  });
  const revealOf = (answer: AnswerView | null, steals: RevealView['steals'] = []): RevealView => ({
    turnId: 'x',
    card: { title: 'Song', artist: 'Artist', year: 1990 },
    cover: null,
    outcome: 'wrong',
    answer,
    steals,
    stolenBy: null,
  });
  const thirtyCharacters = 'Bohemian Rhapsody Remastered X';

  it('keeps the room of the cards for an open verdict with an answer of up to 60 characters', () => {
    expect(revealLayoutOf(revealOf(answerOf(thirtyCharacters, thirtyCharacters)))).toBe('reveal');
    expect(revealLayoutOf(revealOf(null))).toBe('reveal');
  });

  it('gives the room of the cards to a longer answer', () => {
    expect(revealLayoutOf(revealOf(answerOf(`${thirtyCharacters}!`, thirtyCharacters, 'given')))).toBe('tightReveal');
  });

  it('gives the room of the cards to the steal result', () => {
    expect(revealLayoutOf(revealOf(null, [{ playerId: 'tomek', position: 1 }]))).toBe('tightReveal');
  });
});
