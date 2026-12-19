/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { useYears } from './useYears';

type Years = ReturnType<typeof useYears>;

describe('useYears', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  it('sends the JSON content type on a POST without a body (the server answers 415 without it)', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValue({ ok: true, json: () => Promise.resolve({ job: { running: false } }) });
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    let years: Years | undefined;

    const Probe = () => {
      years = useYears();

      return null;
    };

    const root = createRoot(document.createElement('div'));
    await act(async () => root.render(<Probe />));

    await act(async () => years?.stop());

    const stopCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/stop'));
    expect(stopCall?.[1]).toMatchObject({ method: 'POST', headers: { 'Content-Type': 'application/json' } });
    act(() => root.unmount());
  });
});
