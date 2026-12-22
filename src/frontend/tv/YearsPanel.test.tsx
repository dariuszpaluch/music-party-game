/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import type { YearAiState, YearCheckStatus } from '../../shared/years';
import { YearsPanel } from './YearsPanel';

const JOB: YearCheckStatus = {
  running: false,
  done: 9,
  total: 13,
  left: 5,
  unsure: 1,
  stopped: null,
  current: null,
  provider: null,
  isRetrying: false,
  queued: [],
  run: { done: 0, left: 0 },
};

let root: Root;
let container: HTMLDivElement;

const render = async (job: Partial<YearCheckStatus>, ai: YearAiState = 'on'): Promise<void> => {
  globalThis.fetch = jest
    .fn()
    .mockResolvedValue({ ok: true, json: () => Promise.resolve({ job: { ...JOB, ...job }, ai }) }) as typeof fetch;
  await act(async () => root.render(<YearsPanel onShowUnsure={jest.fn()} />));
};

const textOf = (testId: string): string | undefined =>
  container.querySelector(`[data-testid="${testId}"]`)?.textContent ?? undefined;

describe('YearsPanel', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });
  beforeEach(() => {
    container = document.createElement('div');
    root = createRoot(container);
  });
  afterEach(() => act(() => root.unmount()));

  it('shows how many songs the check still has to take', async () => {
    await render({});
    expect(textOf('years-left')).toBe('Do sprawdzenia: 5');
    expect(textOf('years-stopped')).toBeUndefined();
  });

  it('keeps the numbers of all Collections while a check of one Collection runs', async () => {
    await render({ running: true, run: { done: 1, left: 2 } });
    expect(textOf('years-progress')).toBe('Sprawdzono 9 z 13 piosenek');
    expect(textOf('years-left')).toBe('Do sprawdzenia: 5');
  });

  const lightOf = (provider: string): string | null | undefined =>
    container.querySelector(`[data-testid="year-provider-${provider}"]`)?.getAttribute('data-light');

  it.each([
    ['on', 'on', 'klucz API ustawiony'],
    ['no-api-key', 'off', 'brak ANTHROPIC_API_KEY'],
    ['no-host-key', 'off', 'ustaw HOST_KEY'],
  ] as const)('shows if AI is on: %s', async (ai, light, text) => {
    await render({}, ai);
    expect(lightOf('musicBrainz')).toBe('on');
    expect(lightOf('ai')).toBe(light);
    expect(textOf('year-provider-ai')).toContain(text);
  });

  it.each([
    ['look-up-failed', 'failed', 'on'],
    ['ai-failed', 'on', 'failed'],
    ['ai-limit-reached', 'on', 'on'],
  ] as const)('shows which provider failed in the last check: %s', async (stopped, musicBrainzLight, aiLight) => {
    await render({ stopped });
    expect(lightOf('musicBrainz')).toBe(musicBrainzLight);
    expect(lightOf('ai')).toBe(aiLight);
  });

  it('starts a check of all Collections', async () => {
    await render({});
    await act(async () => container.querySelector<HTMLElement>('[data-testid="year-check"]')?.click());
    expect(jest.mocked(globalThis.fetch).mock.calls.at(-1)).toEqual([
      '/api/host/years/check',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ collection: 'all' }) }),
    ]);
  });

  it.each([
    ['look-up-failed', 'Uruchom je jeszcze raz'],
    ['ai-failed', 'AI nie odpowiada'],
    ['ai-limit-reached', 'limit pytań do AI'],
    ['collections-read-only', 'tylko do odczytu'],
    ['year-not-written', 'nie udało się zapisać'],
  ] as const)('says why the check stopped, and lets the host start it again: %s', async (stopped, reason) => {
    await render({ stopped });
    expect(textOf('years-stopped')).toContain(reason);
    expect(container.querySelector<HTMLButtonElement>('[data-testid="year-check"]')!.disabled).toBe(false);
  });
});
