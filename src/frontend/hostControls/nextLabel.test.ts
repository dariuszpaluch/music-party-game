import type { NextView, TurnView } from '../../shared/game';
import { DICTIONARY } from '../shared/i18n';
import { makePlayer, makeReveal, makeTable, makeTurn } from '../testing/viewFixtures';
import { nextLabelOf, type NextInput } from './nextLabel';

const OLA = makePlayer({ id: 'Ola' });
const PLACING = makeTurn({ step: 'placing' });
const REVEALED = makeTurn({ step: 'revealed', position: 1, reveal: makeReveal() });
const view = (turn: TurnView, next: NextView): NextInput => ({ table: makeTable({ turn }), players: [OLA], next });

describe('nextLabelOf', () => {
  const t = DICTIONARY.en;

  it('names the next player only after the Reveal', () => {
    expect(nextLabelOf(t, view(PLACING, { kind: 'turn', playerId: 'Ola' }))).toBe(t.nextAfterReveal);
    expect(nextLabelOf(t, view(REVEALED, { kind: 'turn', playerId: 'Ola' }))).toBe(t.nextPlayer('Ola'));
  });

  it('shows the results when Next ends the game', () => {
    expect(nextLabelOf(t, view(REVEALED, { kind: 'end' }))).toBe(t.showResults);
  });

  it('names nobody when nobody can play', () => {
    expect(nextLabelOf(t, view(REVEALED, { kind: 'nobody' }))).toBe(t.nextAfterReveal);
  });
});
