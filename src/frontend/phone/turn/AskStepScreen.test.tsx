/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import type { ClockView } from '../../../shared/game';
import { DICTIONARY } from '../../shared/i18n';
import { postAction } from '../../shared/postAction';
import { mount, type Mounted } from '../../testing/mount';
import { PlayerKeyContext } from '../usePlayerActions';
import { AskStepScreen } from './AskStepScreen';

jest.mock('../../shared/postAction', () => ({ postAction: jest.fn() }));

const t = DICTIONARY.pl;
const CLOCK: ClockView = { name: 'ask', remainingMs: 7_000, frozen: false, durationMs: 10_000 };
const show = (mode: 'type' | 'voice' = 'type'): Mounted =>
  mount(
    <PlayerKeyContext.Provider value="key-1">
      <AskStepScreen t={t} mode={mode} answerMs={20_000} clock={CLOCK} />
    </PlayerKeyContext.Provider>,
  );

const sent = jest.mocked(postAction);
beforeEach(() => sent.mockResolvedValue(null));

describe('AskStepScreen', () => {
  it('asks "Znasz tytuł i wykonawcę?" with the token chip, the Answer step time of the host mode and NIE / TAK', () => {
    const { container, byTestId } = show();
    expect(container.textContent).toContain('+1 żeton');
    expect(container.querySelector('h1')?.textContent).toBe('Znasz tytuł i wykonawcę?');
    expect(container.textContent).toContain('Tak: masz 20 s, żeby wpisać.');
    expect(byTestId('ask-no')?.textContent).toContain(t.spendNo);
    expect(byTestId('ask-yes')?.textContent).toContain(t.confirmYes);
    expect(show('voice').container.textContent).toContain('Tak: masz 20 s, żeby powiedzieć na głos.');
  });

  it('shows the time left of the ask clock in a small ring', () => {
    expect(show().byTestId('ask-clock')?.textContent).toContain('7');
  });

  it('sends TAK or NIE once, with the Player key', async () => {
    const { byTestId } = show();
    await act(async () => byTestId('ask-yes')?.click());
    expect(byTestId<HTMLButtonElement>('ask-no')?.disabled).toBe(true);
    await act(async () => byTestId('ask-no')?.click());

    const other = show();
    await act(async () => other.byTestId('ask-no')?.click());
    expect(sent.mock.calls).toEqual([
      ['/api/player/ask', { knows: true }, { headers: { 'X-Player-Key': 'key-1' } }],
      ['/api/player/ask', { knows: false }, { headers: { 'X-Player-Key': 'key-1' } }],
    ]);
  });

  it('shows a refusal and lets the player answer again', async () => {
    sent.mockResolvedValue('time-over');
    const { byTestId } = show();
    await act(async () => byTestId('ask-yes')?.click());

    expect(byTestId('ask-problem')?.textContent).toBe(t.gameErrors['time-over']);
    expect(byTestId<HTMLButtonElement>('ask-yes')?.disabled).toBe(false);
  });
});
