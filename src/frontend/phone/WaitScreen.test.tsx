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
  avatar: 'kasia',
  phone: true,
  tokens: 2,
  timeline: [],
  stats: { steals: 0, right: 0 },
};
const GAP_PICK: TurnView = {
  playerId: 'Kasia',
  step: 'guessing',
  gap: null,
  pickedGap: null,
  selectedGap: null,
  steal: null,
  clock: { name: 'gapPick', remainingMs: 42_000, frozen: false, durationMs: 60_000 },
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
  it('shows who plays, that they pick a place, and their clock', () => {
    act(() => root.render(<WaitScreen t={t} turn={GAP_PICK} active={KASIA} mode="type" />));

    expect(screen()?.querySelector('h1')?.textContent).toBe('Teraz gra Kasia');
    expect(screen()?.textContent).toContain('Wybiera miejsce dla piosenki.');
    expect(host.querySelector('[data-testid="watch-clock"]')?.textContent).toContain('Czas: Kasia');
  });

  it('shows the sub of the title step once the gap is confirmed', () => {
    const titleStep: TurnView = {
      ...GAP_PICK,
      pickedGap: 1,
      clock: { name: 'title', remainingMs: 8_000, frozen: true, durationMs: 10_000 },
    };
    act(() => root.render(<WaitScreen t={t} turn={titleStep} active={KASIA} mode="type" />));

    expect(screen()?.textContent).toContain('Wpisuje tytuł.');
    expect(screen()?.textContent).not.toContain('Wybiera miejsce');
    expect(host.querySelector('[data-testid="watch-clock"]')?.getAttribute('data-frozen')).toBe('true');
  });

  it('says "Mówi tytuł." in the title step when the host chose voice', () => {
    const titleStep: TurnView = {
      ...GAP_PICK,
      pickedGap: 1,
      ask: 'yes',
      clock: { name: 'title', remainingMs: 8_000, frozen: false, durationMs: 10_000 },
    };
    act(() => root.render(<WaitScreen t={t} turn={titleStep} active={KASIA} mode="voice" />));

    expect(screen()?.textContent).toContain('Mówi tytuł.');
  });

  it('shows the sub of the ask step while they think whether they know the title', () => {
    const asking: TurnView = {
      ...GAP_PICK,
      pickedGap: 1,
      ask: 'open',
      clock: { name: 'ask', remainingMs: 8_000, frozen: false, durationMs: 10_000 },
    };
    act(() => root.render(<WaitScreen t={t} turn={asking} active={KASIA} mode="type" />));

    expect(screen()?.textContent).toContain('Myśli, czy zna tytuł.');
    expect(host.querySelector('[data-testid="watch-clock"]')).not.toBeNull();
  });

  it('has no ring when the turn has no clock', () => {
    act(() => root.render(<WaitScreen t={t} turn={{ ...GAP_PICK, clock: null }} active={KASIA} mode="type" />));

    expect(host.querySelector('[data-testid="watch-clock"]')).toBeNull();
  });
});
