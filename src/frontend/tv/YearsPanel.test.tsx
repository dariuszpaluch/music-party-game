/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import type { YearCheckStatus } from '../../shared/years';
import { YearsPanel } from './YearsPanel';

const JOB: YearCheckStatus = {
  running: false,
  done: 9,
  total: 13,
  left: 5,
  unsure: 1,
  stopped: null,
  current: null,
  queued: [],
  run: { done: 0, left: 0 },
};

let root: Root;
let container: HTMLDivElement;

const render = async (job: Partial<YearCheckStatus>): Promise<void> => {
  globalThis.fetch = jest
    .fn()
    .mockResolvedValue({ ok: true, json: () => Promise.resolve({ job: { ...JOB, ...job } }) }) as typeof fetch;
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
  ] as const)('says why the check stopped: %s', async (stopped, reason) => {
    await render({ stopped });
    expect(textOf('years-stopped')).toContain(reason);
  });
});
