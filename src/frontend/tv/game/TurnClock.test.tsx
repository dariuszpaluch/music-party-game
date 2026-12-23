/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { DICTIONARY } from '../../shared/i18n';
import { TvLangContext } from '../tvLang';
import { HostStepTile, TurnClock } from './TurnClock';

const t = DICTIONARY.pl;
const CLOCK = { remainingMs: 7_000, frozen: false, durationMs: 20_000 };

const callOf = (answerMode: 'voice' | 'type'): string => {
  const host = document.createElement('div');
  act(() => createRoot(host).render(<TurnClock kind="answerStep" clock={CLOCK} answerMode={answerMode} />));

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

describe('HostStepTile', () => {
  it.each([
    ['pl', 'place', 'Wskaż miejsce'],
    ['pl', 'answerStep', 'Zapytaj o tytuł'],
    ['en', 'place', 'Select the position'],
    ['en', 'answerStep', 'Ask for the title'],
  ] as const)('in the TV language %s the %s step says "%s"', (lang, step, call) => {
    const host = document.createElement('div');
    act(() =>
      createRoot(host).render(
        <TvLangContext value={{ lang, setLang: () => undefined }}>
          <HostStepTile step={step} clock={CLOCK} />
        </TvLangContext>,
      ),
    );

    expect(host.querySelector('[data-testid="host-step"]')?.textContent).toBe(call);
  });
});
