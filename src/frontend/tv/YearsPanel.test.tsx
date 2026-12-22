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
