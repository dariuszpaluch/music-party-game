/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import type { ClockView } from '../../shared/game';
import { DICTIONARY } from '../shared/i18n';
import { AskStepScreen } from './AskStepScreen';
import { sendPlayerAction } from './playerActions';

jest.mock('./playerActions', () => ({ sendPlayerAction: jest.fn() }));

const t = DICTIONARY.pl;
const CLOCK: ClockView = { name: 'ask', remainingMs: 7_000, frozen: false, durationMs: 10_000 };
const byId = (host: HTMLElement, id: string) => host.querySelector(`[data-testid="${id}"]`) as HTMLButtonElement | null;

const show = (mode: 'type' | 'voice' = 'type'): HTMLElement => {
  const host = document.createElement('div');
  document.body.append(host);
  act(() =>
    createRoot(host).render(<AskStepScreen t={t} playerKey="key-1" mode={mode} answerMs={20_000} clock={CLOCK} />),
  );

  return host;
};

const sent = jest.mocked(sendPlayerAction);
beforeAll(() => Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }));
beforeEach(() => sent.mockResolvedValue(null));

describe('AskStepScreen', () => {
  it('asks "Znasz tytuł i wykonawcę?" with the token chip, the Answer step time of the host mode and NIE / TAK', () => {
    const host = show();
    expect(host.textContent).toContain('+1 żeton');
    expect(host.querySelector('h1')?.textContent).toBe('Znasz tytuł i wykonawcę?');
    expect(host.textContent).toContain('Tak: masz 20 s, żeby wpisać.');
    expect(byId(host, 'ask-no')?.textContent).toContain(t.spendNo);
    expect(byId(host, 'ask-yes')?.textContent).toContain(t.confirmYes);
    expect(show('voice').textContent).toContain('Tak: masz 20 s, żeby powiedzieć na głos.');
  });

  it('shows the time left of the ask clock in a small ring', () => {
    expect(byId(show(), 'ask-clock')?.textContent).toContain('7');
  });

  it('sends TAK or NIE once, with the Player key', async () => {
    const host = show();
    await act(async () => byId(host, 'ask-yes')?.click());
    expect(byId(host, 'ask-no')?.disabled).toBe(true);
    await act(async () => byId(host, 'ask-no')?.click());

    const other = show();
    await act(async () => byId(other, 'ask-no')?.click());
    expect(sent.mock.calls).toEqual([
      ['key-1', { name: 'ask', knows: true }],
      ['key-1', { name: 'ask', knows: false }],
    ]);
  });

  it('shows a refusal and lets the player answer again', async () => {
    sent.mockResolvedValue('time-over');
    const host = show();
    await act(async () => byId(host, 'ask-yes')?.click());

    expect(byId(host, 'ask-problem')?.textContent).toBe(t.gameErrors['time-over']);
    expect(byId(host, 'ask-yes')?.disabled).toBe(false);
  });
});
