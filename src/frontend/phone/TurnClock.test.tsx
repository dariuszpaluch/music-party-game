/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import type { ClockView } from '../../shared/game';
import { DICTIONARY } from '../shared/i18n';
import { TurnClock } from './TurnClock';

const t = DICTIONARY.pl;
let container: HTMLDivElement;
let root: Root;

/** Renders the clock of a turn step with `remainingMs` left. */
const render = (name: ClockView['name'], durationMs: number, remainingMs: number): void =>
  act(() => root.render(<TurnClock t={t} clock={{ name, durationMs, remainingMs, frozen: true }} />));

describe('TurnClock', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('shows the gap pick as a label and a ring with the seconds, no "s" and no bar', () => {
    render('gapPick', 60_000, 42_000);
    const clock = container.querySelector('[data-testid="gap-clock"]');
    expect(clock?.textContent).toContain(t.gapPickTime);
    expect(clock?.getAttribute('aria-label')).toBe(t.gapPickTimeLabel(60));
    expect(clock?.querySelector('[role="timer"]')?.textContent).toBe('42');
    expect(clock?.textContent).not.toMatch(/\d\s?s\b/);
  });

  it('names the title step with its own testid and label', () => {
    render('title', 20_000, 12_000);
    const clock = container.querySelector('[data-testid="title-clock"]');
    expect(clock?.textContent).toContain(t.titleTime);
    expect(clock?.querySelector('[role="timer"]')?.textContent).toBe('12');
  });
});
