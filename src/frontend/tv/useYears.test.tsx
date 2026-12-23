/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import { mount } from '../testing/mount';
import { useYears } from './useYears';

type Years = ReturnType<typeof useYears>;

describe('useYears', () => {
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

    await act(async () => void mount(<Probe />));

    await act(async () => years?.stop());

    const stopCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/stop'));
    expect(stopCall?.[1]).toMatchObject({ method: 'POST', headers: { 'Content-Type': 'application/json' } });
  });
});
