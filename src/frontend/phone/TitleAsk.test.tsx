/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import type { ClockView } from '../../shared/game';
import { DICTIONARY } from '../shared/i18n';
import { TitleAsk } from './TitleAsk';

const t = DICTIONARY.pl;
const CLOCK: ClockView = { name: 'ask', remainingMs: 7_000, frozen: false, durationMs: 10_000 };
const byId = (host: HTMLElement, id: string) => host.querySelector(`[data-testid="${id}"]`) as HTMLButtonElement | null;

/** Renders the ask step in a fresh container. */
const show = (mode: 'type' | 'voice' = 'type'): HTMLElement => {
  const host = document.createElement('div');
  document.body.append(host);
  act(() => createRoot(host).render(<TitleAsk t={t} token="seat" mode={mode} titleMs={20_000} clock={CLOCK} />));
  return host;
};

let fetchMock: jest.Mock;
beforeAll(() => Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }));
beforeEach(() => {
  fetchMock = jest.fn().mockResolvedValue({ ok: true });
  Object.assign(globalThis, { fetch: fetchMock });
});

describe('TitleAsk', () => {
  it('asks "Znasz tytuł i wykonawcę?" with the token chip, the title time of the host mode and NIE / TAK', () => {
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

  it('sends TAK or NIE once, with the seat token', async () => {
    const host = show();
    await act(async () => byId(host, 'ask-yes')?.click());
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/player/ask',
      expect.objectContaining({
        body: JSON.stringify({ knows: true }),
        headers: expect.objectContaining({ 'X-Player-Token': 'seat' }),
      }),
    );
    // The view moves the phone on: until then both answers stay off
    expect(byId(host, 'ask-no')?.disabled).toBe(true);

    const other = show();
    await act(async () => byId(other, 'ask-no')?.click());
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/player/ask',
      expect.objectContaining({ body: JSON.stringify({ knows: false }) }),
    );
  });

  it('shows a refusal and lets the player answer again', async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({ error: 'time-over' }) });
    const host = show();
    await act(async () => byId(host, 'ask-yes')?.click());

    expect(byId(host, 'ask-problem')?.textContent).toBe(t.gameErrors['time-over']);
    expect(byId(host, 'ask-yes')?.disabled).toBe(false);
  });
});
