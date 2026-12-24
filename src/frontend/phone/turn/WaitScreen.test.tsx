/**
 * @jest-environment jsdom
 */

import type { AnswerMode, PlacingTurnView } from '../../../shared/game';
import { DICTIONARY } from '../../shared/i18n';
import { mount, type Mounted } from '../../testing/mount';
import { makePlayer, makeTurn } from '../../testing/viewFixtures';
import { WaitScreen } from './WaitScreen';

const t = DICTIONARY.pl;
const KASIA = makePlayer({ id: 'Kasia' });
const SELECTING = makeTurn({
  playerId: 'Kasia',
  clock: { name: 'selection', remainingMs: 42_000, frozen: false, durationMs: 60_000 },
});

const show = (turn: PlacingTurnView, mode: AnswerMode = 'type'): Mounted =>
  mount(<WaitScreen t={t} turn={turn} active={KASIA} mode={mode} />);

describe('WaitScreen', () => {
  it('shows who plays, that they select a place, and their clock', () => {
    const { byTestId } = show(SELECTING);

    expect(byTestId('their-turn')?.querySelector('h1')?.textContent).toBe(t.theirTurn('Kasia'));
    expect(byTestId('their-turn')?.textContent).toContain(t.waitSelecting);
    expect(byTestId('watch-clock')?.textContent).toContain(t.waitClock('Kasia'));
  });

  it('shows the sub of the Answer step once the position is confirmed', () => {
    const answerStep: PlacingTurnView = {
      ...SELECTING,
      confirmedSelection: 1,
      clock: { name: 'answerStep', remainingMs: 8_000, frozen: true, durationMs: 10_000 },
    };
    const { byTestId } = show(answerStep);

    expect(byTestId('their-turn')?.textContent).toContain(t.waitTyping);
    expect(byTestId('their-turn')?.textContent).not.toContain(t.waitSelecting);
    expect(byTestId('watch-clock')?.getAttribute('data-frozen')).toBe('true');
  });

  it('says the saying sub in the Answer step when the host chose voice', () => {
    const answerStep: PlacingTurnView = {
      ...SELECTING,
      confirmedSelection: 1,
      ask: 'yes',
      clock: { name: 'answerStep', remainingMs: 8_000, frozen: false, durationMs: 10_000 },
    };
    const { byTestId } = show(answerStep, 'voice');

    expect(byTestId('their-turn')?.textContent).toContain(t.waitSaying);
  });

  it('shows the sub of the ask step while they think whether they know the title', () => {
    const asking: PlacingTurnView = {
      ...SELECTING,
      confirmedSelection: 1,
      ask: 'open',
      clock: { name: 'ask', remainingMs: 8_000, frozen: false, durationMs: 10_000 },
    };
    const { byTestId } = show(asking);

    expect(byTestId('their-turn')?.textContent).toContain(t.waitAsking);
    expect(byTestId('watch-clock')).not.toBeNull();
  });

  it('has no ring when the turn has no clock', () => {
    const { byTestId } = show({ ...SELECTING, clock: null });

    expect(byTestId('watch-clock')).toBeNull();
  });
});
