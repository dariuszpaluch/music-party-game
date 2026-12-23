/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import { DICTIONARY } from '../shared/i18n';
import { mount } from '../testing/mount';
import { makePlayer, makeTimeline } from '../testing/viewFixtures';
import { MeBar } from './MeBar';

const ME = makePlayer({ id: 'Ola', tokens: 2, timeline: makeTimeline([1967, 1988, 2008, 2016]) });

describe('MeBar', () => {
  it('shows my name and card count, and tells a screen reader my cards and tokens', () => {
    const bar = mount(<MeBar t={DICTIONARY.pl} me={ME} onOpen={jest.fn()} />).byTestId('me-bar');

    expect(bar?.textContent).toContain('Ola');
    expect(bar?.textContent).toContain('4');
    expect(bar?.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Masz 4 karty i 2 z 5 żetonów');
  });

  it('opens my timeline on a tap and gives the button to the caller, for the focus later', () => {
    const onOpen = jest.fn();
    const me = { ...ME, timeline: makeTimeline([1967]) };
    const bar = mount(<MeBar t={DICTIONARY.pl} me={me} onOpen={onOpen} />).byTestId('me-bar');

    act(() => bar?.click());

    expect(onOpen).toHaveBeenCalledWith(bar);
    expect(bar?.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Masz 1 kartę i 2 z 5 żetonów');
  });
});
