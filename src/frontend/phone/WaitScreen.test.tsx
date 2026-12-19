/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import type { PublicPlayer, TurnView } from '../../shared/game';
import { DICTIONARY } from '../shared/i18n';
import { WaitScreen } from './WaitScreen';

const t = DICTIONARY.pl;
const KASIA: PublicPlayer = {
  id: 'Kasia',
  name: 'Kasia',
  color: '#33c0e4',
  avatar: 'avatar-1',
  phone: true,
  tokens: 2,
  timeline: [],
  stats: { steals: 0, right: 0 },
};
const SELECTING: TurnView = {
  playerId: 'Kasia',
  cardKey: 'card-1',
  step: 'placing',
  position: null,
  confirmedSelection: null,
  selection: null,
  steal: null,
  clock: { name: 'selection', remainingMs: 42_000, frozen: false, durationMs: 60_000 },
  ask: null,
  reveal: null,
};

let host: HTMLElement;
let root: Root;

beforeAll(() => Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }));
beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const screen = () => host.querySelector('[data-testid="their-turn"]');

describe('WaitScreen', () => {
  it('shows who plays, that they select a place, and their clock', () => {
    act(() => root.render(<WaitScreen t={t} turn={SELECTING} active={KASIA} mode="type" />));

    expect(screen()?.querySelector('h1')?.textContent).toBe(t.theirTurn('Kasia'));
    expect(screen()?.textContent).toContain(t.waitSelecting);
    expect(host.querySelector('[data-testid="watch-clock"]')?.textContent).toContain(t.waitClock('Kasia'));
  });

  it('shows the sub of the Answer step once the position is confirmed', () => {
    const answerStep: TurnView = {
      ...SELECTING,
      confirmedSelection: 1,
      clock: { name: 'answerStep', remainingMs: 8_000, frozen: true, durationMs: 10_000 },
    };
    act(() => root.render(<WaitScreen t={t} turn={answerStep} active={KASIA} mode="type" />));

    expect(screen()?.textContent).toContain(t.waitTyping);
    expect(screen()?.textContent).not.toContain(t.waitSelecting);
    expect(host.querySelector('[data-testid="watch-clock"]')?.getAttribute('data-frozen')).toBe('true');
  });

  it('says the saying sub in the Answer step when the host chose voice', () => {
    const answerStep: TurnView = {
      ...SELECTING,
      confirmedSelection: 1,
      ask: 'yes',
      clock: { name: 'answerStep', remainingMs: 8_000, frozen: false, durationMs: 10_000 },
    };
    act(() => root.render(<WaitScreen t={t} turn={answerStep} active={KASIA} mode="voice" />));

    expect(screen()?.textContent).toContain(t.waitSaying);
  });

  it('shows the sub of the ask step while they think whether they know the title', () => {
    const asking: TurnView = {
      ...SELECTING,
      confirmedSelection: 1,
      ask: 'open',
      clock: { name: 'ask', remainingMs: 8_000, frozen: false, durationMs: 10_000 },
    };
    act(() => root.render(<WaitScreen t={t} turn={asking} active={KASIA} mode="type" />));

    expect(screen()?.textContent).toContain(t.waitAsking);
    expect(host.querySelector('[data-testid="watch-clock"]')).not.toBeNull();
  });

  it('has no ring when the turn has no clock', () => {
    act(() => root.render(<WaitScreen t={t} turn={{ ...SELECTING, clock: null }} active={KASIA} mode="type" />));

    expect(host.querySelector('[data-testid="watch-clock"]')).toBeNull();
  });
});
