/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { DICTIONARY } from '../../shared/i18n';
import { TurnClock } from './TurnClock';

const t = DICTIONARY.pl;
const CLOCK = { remainingMs: 7_000, frozen: false, durationMs: 20_000 };

/** Renders the title clock for the answer mode and returns its text. */
const callOf = (answerMode: 'voice' | 'type'): string => {
  const host = document.createElement('div');
  act(() => createRoot(host).render(<TurnClock kind="title" clock={CLOCK} answerMode={answerMode} />));
  return host.textContent ?? '';
};

beforeAll(() => Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }));

describe('TurnClock title call', () => {
  it('says "Mówi tytuł" for voice and "Wpisuje tytuł" for typing', () => {
    expect(callOf('voice')).toContain(t.sayingTvCall);
    expect(callOf('type')).toContain(t.typingTv);
    expect(callOf('voice')).not.toContain(t.typingTv);
  });
});
