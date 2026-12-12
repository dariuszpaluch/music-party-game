/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import type { YearsJobStatus } from '../../shared/years';
import { DICTIONARY } from '../shared/i18n';
import { YearsBand } from './YearsBand';

const idle: YearsJobStatus = {
  running: false,
  done: 4,
  total: 9,
  unsure: 1,
  stopped: false,
  current: null,
  queued: [],
};

/**
 * Renders the band.
 * @param job - The job status.
 * @returns the host element and an unmount function.
 */
const render = (job: YearsJobStatus) => {
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() => root.render(<YearsBand job={job} onCheckAll={() => undefined} onStop={() => undefined} />));
  return { host, unmount: () => act(() => root.unmount()) };
};

describe('YearsBand', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  it('says so when the check stopped on an error', () => {
    const { host, unmount } = render({ ...idle, stopped: true });
    const alert = host.querySelector('[data-testid="years-stopped"]');
    expect(alert?.getAttribute('role')).toBe('alert');
    expect(alert?.textContent).toBe(DICTIONARY.pl.yearsStopped);
    unmount();
  });

  it('has no alert when the check did not stop, or runs again', () => {
    expect(render(idle).host.querySelector('[data-testid="years-stopped"]')).toBeNull();
    const running = render({ ...idle, stopped: true, running: true });
    expect(running.host.querySelector('[data-testid="years-stopped"]')).toBeNull();
    running.unmount();
  });
});
