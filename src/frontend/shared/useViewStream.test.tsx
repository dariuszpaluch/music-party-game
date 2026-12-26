/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import { mount, type Mounted } from '../testing/mount';
import { useCountdown, type Running } from './useCountdown';
import { useViewStream, type ViewStreamOptions } from './useViewStream';

type View = { round: number };
type Listener = (event: { data: string }) => void;

/** As a browser's EventSource: a closed stream gives no more events. */
class FakeSource {
  static readonly CLOSED = 2;
  static opened: FakeSource[] = [];
  readyState = 1;
  onerror: (() => void) | null = null;
  private readonly listeners = new Map<string, Listener[]>();

  constructor(readonly url: string) {
    FakeSource.opened.push(this);
  }

  addEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  close(): void {
    this.readyState = FakeSource.CLOSED;
  }

  emit(type: string, data: string): void {
    if (this.readyState !== FakeSource.CLOSED) {
      act(() => this.listeners.get(type)?.forEach((listener) => listener({ data })));
    }
  }

  /** The connection broke: the browser tries again by itself. */
  drop(): void {
    this.readyState = 0;
    act(() => this.onerror?.());
  }

  /** The server answered with an error status: the browser closes the stream for good. */
  refuse(): void {
    this.readyState = FakeSource.CLOSED;
    act(() => this.onerror?.());
  }
}

const openStreams = (): FakeSource[] => FakeSource.opened.filter(({ readyState }) => readyState !== FakeSource.CLOSED);
const lastStream = (): FakeSource => FakeSource.opened[FakeSource.opened.length - 1];
const pass = (ms: number): void => act(() => jest.advanceTimersByTime(ms));

const showPage = (visible: boolean): void => {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => (visible ? 'visible' : 'hidden'),
  });
  act(() => void document.dispatchEvent(new Event('visibilitychange')));
};

type Stream = (() => View | undefined) & Pick<Mounted, 'unmount'> & { show: (url: string | null) => void };

const mountStream = (options?: ViewStreamOptions<unknown>): Stream => {
  let view: View | undefined;

  const Probe = ({ url }: { url: string | null }) => {
    view = useViewStream<View>(url, options);

    return null;
  };

  const { rerender, unmount } = mount(<Probe url="/events" />);

  return Object.assign(() => view, { unmount, show: (url: string | null) => rerender(<Probe url={url} />) });
};

beforeAll(() => Object.assign(globalThis, { EventSource: FakeSource }));

beforeEach(() => {
  jest.useFakeTimers();
  FakeSource.opened = [];
  showPage(true);
});

afterEach(() => jest.useRealTimers());

describe('useViewStream', () => {
  it('gives the view of the last view event', () => {
    const view = mountStream();

    expect(view()).toBeUndefined();
    lastStream().emit('view', '{"round":1}');
    lastStream().emit('view', '{"round":2}');

    expect(view()).toEqual({ round: 2 });
    expect(FakeSource.opened.map(({ url }) => url)).toEqual(['/events']);
  });

  it('gives each other event that the caller asks for, and counts it as a sign of life', () => {
    const onEvent = jest.fn();
    const view = mountStream({ otherEvent: { name: 'song', onEvent } });
    const first = lastStream();
    first.emit('view', '{"round":1}');
    pass(9_000);
    first.emit('song', '{"volume":25}');
    first.emit('song', 'null');
    pass(9_000);

    expect(onEvent.mock.calls).toEqual([[{ volume: 25 }], [null]]);
    expect(view()).toEqual({ round: 1 });
    expect(openStreams()).toEqual([first]);
  });

  describe('a lost connection', () => {
    const mountWithLoss = () => {
      const onLost = jest.fn();
      const { unmount } = mountStream({ onLost });
      lastStream().emit('view', '{"round":1}');

      return { onLost, unmount };
    };

    it('is lost 10 s after the connection broke, once, also when each new try fails', () => {
      const { onLost } = mountWithLoss();
      pass(4_000);
      lastStream().drop();
      pass(2_000);
      lastStream().drop();
      pass(7_999);
      expect(onLost).not.toHaveBeenCalled();

      pass(1);
      lastStream().drop();
      pass(60_000);
      expect(onLost).toHaveBeenCalledTimes(1);
    });

    it('is lost after 10 s without a sign of life', () => {
      const { onLost } = mountWithLoss();
      pass(5_000);
      lastStream().emit('ping', '1');
      pass(9_999);
      expect(onLost).not.toHaveBeenCalled();

      pass(1);
      expect(onLost).toHaveBeenCalledTimes(1);
    });

    it('is not lost after a shorter break, and the next break counts from its own start', () => {
      const { onLost } = mountWithLoss();
      lastStream().drop();
      pass(9_000);
      lastStream().emit('view', '{"round":1}');
      pass(4_000);
      lastStream().drop();
      pass(9_999);
      expect(onLost).not.toHaveBeenCalled();

      pass(1);
      expect(onLost).toHaveBeenCalledTimes(1);
    });

    it('is not reported after the screen goes away', () => {
      const { onLost, unmount } = mountWithLoss();
      lastStream().drop();
      unmount();
      pass(60_000);

      expect(onLost).not.toHaveBeenCalled();
    });
  });

  it('counts a clock from the moment its view came, also on a countdown that opens later', () => {
    const Countdown = ({ clock }: { clock: Running }) => <b>{useCountdown(clock)}</b>;

    const Screen = ({ isOpen }: { isOpen: boolean }) => {
      const view = useViewStream<{ clock: Running }>('/events');

      return isOpen && view ? <Countdown clock={view.clock} /> : null;
    };

    const { container, rerender } = mount(<Screen isOpen={false} />);
    lastStream().emit('view', '{"clock":{"remainingMs":10000,"frozen":false}}');
    pass(4_000);
    rerender(<Screen isOpen />);

    expect(container.textContent).toBe('6');
  });

  it('clears the view of the old stream when the address changes or goes away', () => {
    const view = mountStream();
    lastStream().emit('view', '{"round":1}');

    view.show('/other');
    expect(view()).toBeUndefined();
    expect(openStreams().map(({ url }) => url)).toEqual(['/other']);

    lastStream().emit('view', '{"round":2}');
    view.show(null);
    expect(view()).toBeUndefined();
    expect(openStreams()).toEqual([]);
  });

  it('opens a new stream when nothing came for 10 s, and keeps the view', () => {
    const view = mountStream();
    const first = lastStream();
    first.emit('view', '{"round":1}');

    pass(9_999);
    expect(openStreams()).toEqual([first]);

    pass(1);
    expect(first.readyState).toBe(FakeSource.CLOSED);
    expect(openStreams()).toEqual([lastStream()]);
    expect(lastStream()).not.toBe(first);
    expect(view()).toEqual({ round: 1 });
  });

  it('keeps the stream while pings come', () => {
    mountStream();
    const first = lastStream();

    pass(5_000);
    first.emit('ping', '1');
    pass(9_999);

    expect(openStreams()).toEqual([first]);
  });

  it('tells the caller when the server refused the stream, and opens a new one 2 s later', () => {
    const onRefused = jest.fn();
    mountStream({ onRefused });
    const first = lastStream();

    first.refuse();
    expect(onRefused).toHaveBeenCalledTimes(1);
    expect(openStreams()).toEqual([]);

    pass(2_000);
    expect(openStreams()).toEqual([lastStream()]);
    expect(lastStream()).not.toBe(first);
  });

  it('with closeWhenHidden, holds no stream while the page is hidden and opens one when the page shows again', () => {
    const view = mountStream({ closeWhenHidden: true });
    const first = lastStream();
    first.emit('view', '{"round":1}');

    showPage(false);
    expect(openStreams()).toEqual([]);
    pass(60_000);
    expect(openStreams()).toEqual([]);

    showPage(true);
    expect(openStreams()).toEqual([lastStream()]);
    expect(lastStream()).not.toBe(first);
    expect(view()).toEqual({ round: 1 });
  });

  it('with closeWhenHidden, opens no stream on a page that starts hidden', () => {
    showPage(false);
    mountStream({ closeWhenHidden: true });

    expect(FakeSource.opened).toEqual([]);
  });

  it('without closeWhenHidden, a hidden page keeps its stream', () => {
    mountStream();
    const first = lastStream();

    showPage(false);

    expect(openStreams()).toEqual([first]);
  });

  it('closes the stream and stops following the page when the screen goes away', () => {
    const { unmount } = mountStream({ closeWhenHidden: true });
    unmount();

    showPage(false);
    showPage(true);
    pass(60_000);

    expect(FakeSource.opened).toHaveLength(1);
    expect(openStreams()).toEqual([]);
  });
});
