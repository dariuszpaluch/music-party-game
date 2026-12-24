/**
 * @jest-environment jsdom
 */

import { DICTIONARY } from '../../../shared/i18n';
import { mount } from '../../../testing/mount';
import { TvLangContext } from '../../tvLang';
import { HostStepTile } from './HostStepTile';
import { TurnClock } from './TurnClock';

const t = DICTIONARY.pl;
const CLOCK = { remainingMs: 7_000, frozen: false, durationMs: 20_000 };

const callOf = (answerMode: 'voice' | 'type'): string =>
  mount(<TurnClock kind="answerStep" clock={CLOCK} answerMode={answerMode} />).container.textContent ?? '';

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
    const { byTestId } = mount(
      <TvLangContext value={{ lang, setLang: () => undefined }}>
        <HostStepTile step={step} clock={CLOCK} />
      </TvLangContext>,
    );

    expect(byTestId('host-step')?.textContent).toBe(call);
  });
});
