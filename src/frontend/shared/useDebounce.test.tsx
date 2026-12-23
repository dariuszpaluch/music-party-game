/**
 * @jest-environment jsdom
 */
import { StrictMode } from 'react';

import { mount } from '../testing/mount';
import { useDebounce } from './useDebounce';

const WAIT_MS = 300;

const mountDebounce = () => {
  let debounce: ReturnType<typeof useDebounce<string>> | undefined;

  const Probe = ({ send }: { send: (value: string) => void }) => {
    debounce = useDebounce(send, WAIT_MS);

    return null;
  };

  const probe = (send: (value: string) => void) => (
    <StrictMode>
      <Probe send={send} />
    </StrictMode>
  );
  const send = jest.fn();
  const { rerender, unmount } = mount(probe(send));

  return {
    send,
    unmount,
    changeSend: (next: (value: string) => void) => rerender(probe(next)),
    debounce: () => debounce!,
  };
};

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('useDebounce', () => {
  it('sends only the last value, once, when the wait after it ends', () => {
    const { send, debounce } = mountDebounce();

    debounce().sendLater('a');
    jest.advanceTimersByTime(299);
    debounce().sendLater('ab');
    jest.advanceTimersByTime(299);
    expect(send.mock.calls).toEqual([]);

    jest.advanceTimersByTime(1);
    expect(send.mock.calls).toEqual([['ab']]);

    jest.runAllTimers();
    expect(send.mock.calls).toEqual([['ab']]);
  });

  it('sends the value that waits now, and not again after the wait or when the component goes away', () => {
    const { send, debounce, unmount } = mountDebounce();

    debounce().sendLater('a');
    debounce().sendNow();
    expect(send.mock.calls).toEqual([['a']]);

    debounce().sendNow();
    jest.runAllTimers();
    unmount();
    expect(send.mock.calls).toEqual([['a']]);
  });

  it('never sends a dropped value', () => {
    const { send, debounce, unmount } = mountDebounce();

    debounce().sendLater('a');
    debounce().drop();
    debounce().sendNow();
    jest.runAllTimers();
    unmount();

    expect(send.mock.calls).toEqual([]);
  });

  it('sends the value that waits once when the component goes away', () => {
    const { send, debounce, unmount } = mountDebounce();

    debounce().sendLater('a');
    unmount();
    expect(send.mock.calls).toEqual([['a']]);

    jest.runAllTimers();
    expect(send.mock.calls).toEqual([['a']]);
  });

  it('keeps the wait over a new render, and sends with the newest callback', () => {
    const { send, debounce, changeSend, unmount } = mountDebounce();
    const newest = jest.fn();

    debounce().sendLater('a');
    changeSend(newest);
    jest.advanceTimersByTime(WAIT_MS);
    debounce().sendLater('b');
    unmount();

    expect(send.mock.calls).toEqual([]);
    expect(newest.mock.calls).toEqual([['a'], ['b']]);
  });
});
