/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { Record as LedRecord } from './Record';

describe('Record tone', () => {
  it.each(['gold', 'silver', 'bronze', 'black'] as const)('the %s tone sets its class', (tone) => {
    const host = document.createElement('div');
    act(() => createRoot(host).render(<LedRecord tone={tone} />));
    expect(host.firstElementChild?.classList.contains(tone)).toBe(true);
  });
});
