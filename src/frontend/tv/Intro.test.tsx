/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import { HostControlsContext } from '../hostControls/hostControls';
import { DICTIONARY } from '../shared/i18n';
import { mount, type Mounted } from '../testing/mount';
import { Intro } from './Intro';

const INTRO_MS = 35_000;
const SCENE_MS = 5_000;
const STEP_MS = 100;

const introEndingWith = (onEnd: () => void) => (
  <HostControlsContext.Provider value={{ t: DICTIONARY.pl, sender: 'tv', game: null }}>
    <Intro target={10} onEnd={onEnd}>
      <button type="button">Wróć</button>
    </Intro>
  </HostControlsContext.Provider>
);

/** In small steps: React sets the clock of the next scene only after an `act`. `ms` is a multiple of `STEP_MS`. */
const pass = (ms: number): void => {
  for (let passed = 0; passed < ms; passed += STEP_MS) {
    act(() => void jest.advanceTimersByTime(STEP_MS));
  }
};

const click = ({ byTestId }: Mounted, step: number): void => act(() => byTestId(`intro-step-${step}`)?.click());

describe.each([
  ['with motion', false],
  ['with reduced motion', true],
])('the Intro %s', (_name, isReduced) => {
  beforeEach(() => {
    jest.useFakeTimers();
    window.matchMedia = ((query: string) => ({
      matches: isReduced,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
  });
  afterEach(() => {
    jest.useRealTimers();
    // @ts-expect-error jsdom has no matchMedia: put it back as it was
    delete window.matchMedia;
  });

  it('plays once and ends after the last scene, also when the TV gets new views', () => {
    const onEnd = jest.fn();
    const { rerender } = mount(introEndingWith(() => undefined));

    pass(SCENE_MS / 2);
    rerender(introEndingWith(onEnd));
    pass(INTRO_MS - SCENE_MS / 2 - STEP_MS);
    expect(onEnd).not.toHaveBeenCalled();

    pass(STEP_MS);
    expect(onEnd).toHaveBeenCalledTimes(1);
    pass(INTRO_MS);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('goes on to its end from the scene that the host clicks, also an earlier one or the same one', () => {
    const onEnd = jest.fn();
    const intro = mount(introEndingWith(onEnd));

    click(intro, 5);
    pass(SCENE_MS - STEP_MS);
    click(intro, 5);
    pass(SCENE_MS * 2 - STEP_MS);
    expect(onEnd).not.toHaveBeenCalled();

    click(intro, 0);
    pass(INTRO_MS - STEP_MS);
    expect(onEnd).not.toHaveBeenCalled();
    pass(STEP_MS);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });
});
