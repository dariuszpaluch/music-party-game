/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import type { PublicPlayer, TurnView } from '../../shared/game';
import { DICTIONARY } from '../shared/i18n';
import { PhoneWatch, WatchHero } from './PhoneWatch';
import type { WatchStage } from './watchStage';

const ME: PublicPlayer = {
  id: 'Tomek',
  name: 'Tomek',
  color: '#33c0e4',
  avatar: 'kasia',
  phone: true,
  tokens: 2,
  timeline: [{ year: 1990, title: 'T', artist: 'A' }],
  stats: { steals: 0, right: 0 },
};

let host: HTMLElement;
let root: Root;

/** Renders the watch frame of `ME` on the given stage. */
const render = (stage: WatchStage): void =>
  act(() =>
    root.render(
      <PhoneWatch t={DICTIONARY.pl} me={ME} token="x" stage={stage} round={1} phaseChip={null} paused={false}>
        <p>body</p>
      </PhoneWatch>,
    ),
  );

const sheet = (): Element | null => host.querySelector('[data-testid="my-timeline-sheet"]');

describe('PhoneWatch', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    // jsdom has no modal dialogs; the sheet only needs the call to exist
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
  });

  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it('closes my timeline sheet when the steal window opens, so "Kradnę!" is not hidden', () => {
    render('typing');
    act(() => host.querySelector<HTMLButtonElement>('[aria-describedby]')?.click());
    expect(sheet()).not.toBeNull();

    render('stealopen');

    expect(sheet()).toBeNull();
  });

  it('keeps the sheet open while the stage does not change to a steal', () => {
    render('picking');
    act(() => host.querySelector<HTMLButtonElement>('[aria-describedby]')?.click());

    render('typing');

    expect(sheet()).not.toBeNull();
  });

  it('puts the "?" of the title step where the TV shows it: a new tap after "Zmień miejsce" wins over the confirmed gap', () => {
    const active = { ...ME, timeline: [1980, 1990, 2000].map((year) => ({ year, title: 'T', artist: 'A' })) };
    const turn = { step: 'guessing', gap: null, pickedGap: 0, selectedGap: 2 } as TurnView;
    act(() => root.render(<WatchHero t={DICTIONARY.pl} turn={turn} active={active} typing />));
    const gap = host.querySelector('[data-testid="watch-gap"]');
    // After 1980 and 1990, before 2000
    expect([...gap!.parentElement!.children].indexOf(gap!)).toBe(2);
  });
});
