/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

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

const roots: Root[] = [];

type Mounted = (() => View | undefined) & { show: (url: string | null) => void };

const mount = (options?: ViewStreamOptions): Mounted => {
  let view: View | undefined;
  const root = createRoot(document.createElement('div'));
  roots.push(root);

  const Probe = ({ url }: { url: string | null }) => {
    view = useViewStream<View>(url, options);

    return null;
  };

  const show = (url: string | null): void => act(() => root.render(<Probe url={url} />));
  show('/events');

  return Object.assign(() => view, { show });
};

beforeAll(() => Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, EventSource: FakeSource }));

beforeEach(() => {
  jest.useFakeTimers();
  FakeSource.opened = [];
  showPage(true);
});

afterEach(() => {
  act(() => roots.splice(0).forEach((root) => root.unmount()));
  jest.useRealTimers();
});

describe('useViewStream', () => {
  it('gives the view of the last view event', () => {
    const view = mount();

    expect(view()).toBeUndefined();
    lastStream().emit('view', '{"round":1}');
    lastStream().emit('view', '{"round":2}');

    expect(view()).toEqual({ round: 2 });
    expect(FakeSource.opened.map(({ url }) => url)).toEqual(['/events']);
  });

  it('clears the view of the old stream when the address changes or goes away', () => {
    const view = mount();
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
    const view = mount();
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
    mount();
    const first = lastStream();

    pass(5_000);
    first.emit('ping', '1');
    pass(9_999);

    expect(openStreams()).toEqual([first]);
  });

  it('tells the caller when the server refused the stream, and opens a new one 2 s later', () => {
    const onRefused = jest.fn();
    mount({ onRefused });
    const first = lastStream();

    first.refuse();
    expect(onRefused).toHaveBeenCalledTimes(1);
    expect(openStreams()).toEqual([]);

    pass(2_000);
    expect(openStreams()).toEqual([lastStream()]);
    expect(lastStream()).not.toBe(first);
  });

  it('with closeWhenHidden, holds no stream while the page is hidden and opens one when the page shows again', () => {
    const view = mount({ closeWhenHidden: true });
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
    mount({ closeWhenHidden: true });

    expect(FakeSource.opened).toEqual([]);
  });

  it('without closeWhenHidden, a hidden page keeps its stream', () => {
    mount();
    const first = lastStream();

    showPage(false);

    expect(openStreams()).toEqual([first]);
  });

  it('closes the stream and stops following the page when the screen goes away', () => {
    mount({ closeWhenHidden: true });
    act(() => roots.splice(0).forEach((root) => root.unmount()));

    showPage(false);
    showPage(true);
    pass(60_000);

    expect(FakeSource.opened).toHaveLength(1);
    expect(openStreams()).toEqual([]);
  });
});
