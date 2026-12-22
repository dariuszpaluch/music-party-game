/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import type { SongRow, SongsPage } from '../../shared/songs';
import type { YearCheckStatus } from '../../shared/years';
import { SongListScreen } from './SongListScreen';

const song = (spotifyId: string, title: string): SongRow => ({
  spotifyId,
  title,
  artist: 'Wilki',
  year: 2006,
  source: 'csv',
  unsure: false,
  isChecked: false,
  collections: ['fx-mixed'],
  switchedOn: true,
});
const PAGE: SongsPage = {
  items: [song('T1', 'Baśka'), song('T2', 'Urke'), song('T3', 'Eli lama sabachtani')],
  total: 3,
  scope: 3,
  switchedOff: 0,
  unsure: 0,
  toCheck: 2,
  picked: ['fx-mixed'],
  available: [{ code: 'fx-mixed', name: 'Mixed' }],
};
const IDLE: YearCheckStatus = {
  running: false,
  done: 0,
  total: 3,
  left: 3,
  unsure: 0,
  stopped: null,
  current: null,
  queued: [],
  run: { done: 0, left: 0 },
};

const SEARCH_WAIT_MS = 300;

type Call = { url: string; method: string; body: unknown };

let container: HTMLDivElement;
let root: Root;
let calls: Call[];
let job: YearCheckStatus;

const answer = (body: unknown): Response => ({ ok: true, status: 200, json: () => Promise.resolve(body) }) as Response;

const fakeFetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = String(input);
  const method = init?.method ?? 'GET';
  calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });

  if (url.startsWith('/api/host/years')) {
    return Promise.resolve(answer({ job }));
  }

  return Promise.resolve(method === 'GET' ? answer(PAGE) : ({ ok: true, status: 204 } as Response));
};

const byTestId = <T extends HTMLElement>(testId: string): T[] => [
  ...container.querySelectorAll<T>(`[data-testid="${testId}"]`),
];
const posts = (): Call[] => calls.filter(({ method }) => method === 'POST');

const click = async (element: HTMLElement): Promise<void> => {
  await act(async () => element.click());
};

const open = async (): Promise<void> => {
  await act(async () => root.render(<SongListScreen canPreview onClose={() => undefined} />));
};

describe('SongListScreen', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };

    Object.assign(globalThis, {
      IntersectionObserver: class {
        observe = (): void => undefined;
        disconnect = (): void => undefined;
      },
    });
  });

  beforeEach(() => {
    calls = [];
    job = IDLE;
    globalThis.fetch = jest.fn(fakeFetch) as typeof fetch;
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('starts no Year check by itself when it opens', async () => {
    await open();
    expect(byTestId('song-row')).toHaveLength(3);
    expect(posts()).toEqual([]);
    expect(byTestId('year-check-progress')).toEqual([]);
  });

  it('switches off, switches on and checks the years of the ticked songs only', async () => {
    await open();
    expect(byTestId('songs-selection')).toEqual([]);
    const [first, , third] = byTestId<HTMLInputElement>('song-select');
    await click(first);
    await click(third);
    expect(byTestId('songs-selected')[0].textContent).toBe('2 zaznaczone');

    await click(byTestId('songs-switch-off')[0]);
    await click(byTestId('songs-switch-on')[0]);
    await click(byTestId('songs-check-years')[0]);
    expect(posts()).toEqual([
      { url: '/api/host/songs/switch', method: 'POST', body: { spotifyIds: ['T1', 'T3'], switchedOn: false } },
      { url: '/api/host/songs/switch', method: 'POST', body: { spotifyIds: ['T1', 'T3'], switchedOn: true } },
      { url: '/api/host/years/check', method: 'POST', body: { spotifyIds: ['T1', 'T3'] } },
    ]);
  });

  it('keeps a selection made right after the list opens', async () => {
    await open();
    await click(byTestId('song-select')[0]);
    await act(() => new Promise((resolve) => setTimeout(resolve, SEARCH_WAIT_MS)));
    expect(byTestId('songs-selected')[0].textContent).toBe('1 zaznaczona');
  });

  it('ticks every visible song from the header, and clears them again', async () => {
    await open();
    const all = byTestId<HTMLInputElement>('songs-select-all')[0];
    await click(byTestId<HTMLInputElement>('song-select')[1]);
    expect(all.indeterminate).toBe(true);

    await click(all);
    expect(byTestId<HTMLInputElement>('song-select').map(({ checked }) => checked)).toEqual([true, true, true]);
    expect(all).toMatchObject({ checked: true, indeterminate: false });

    await click(all);
    expect(byTestId<HTMLInputElement>('song-select').map(({ checked }) => checked)).toEqual([false, false, false]);
    expect(byTestId('songs-selection')).toEqual([]);
  });

  it('starts the Year check of the Collection filter, whatever the tab', async () => {
    await open();
    expect(byTestId('songs-check-collection')[0].textContent).toBe('Sprawdź lata (2)');
    await click(byTestId('songs-check-collection')[0]);
    await click(
      [...container.querySelectorAll<HTMLElement>('[role="radio"]')].find(
        ({ textContent }) => textContent === 'Wyłączone',
      )!,
    );
    const filter = byTestId<HTMLSelectElement>('songs-collection')[0];

    for (const value of ['fx-mixed', 'all']) {
      await act(async () => {
        filter.value = value;
        filter.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await click(byTestId('songs-check-collection')[0]);
    }

    expect(posts()).toEqual(
      ['picked', 'fx-mixed', 'all'].map((collection) => ({
        url: '/api/host/years/check',
        method: 'POST',
        body: { collection },
      })),
    );
  });

  it('has no button for the Collection filter when the check has nothing to take there', async () => {
    PAGE.toCheck = 0;

    try {
      await open();
      expect(byTestId('song-row')).toHaveLength(3);
      expect(byTestId('songs-check-collection')).toEqual([]);
    } finally {
      PAGE.toCheck = 2;
    }
  });

  it('shows the songs of the run, done and left, only while a check runs', async () => {
    job = { ...IDLE, running: true, total: 90, done: 40, queued: ['T2'], run: { done: 1, left: 2 } };
    await open();
    expect(byTestId('year-check-progress')[0].textContent).toContain('Sprawdzam lata · gotowe: 1 · zostało: 2');
    expect(container.querySelector('[role="progressbar"]')?.getAttribute('aria-valuemax')).toBe('3');
    expect(byTestId('years-band')).toEqual([]);
  });

  it('"Zostaw" writes the year, and says so in the list when the CSV folder is read only', async () => {
    PAGE.items[0] = { ...PAGE.items[0], unsure: true, isChecked: true, proposedMusicBrainz: 1999 };
    globalThis.fetch = jest.fn((input: RequestInfo | URL, init?: RequestInit) =>
      init?.method === 'PUT'
        ? fakeFetch(input, init).then(
            () =>
              ({
                ok: false,
                status: 409,
                json: () => Promise.resolve({ error: 'collections-read-only' }),
              }) as Response,
          )
        : fakeFetch(input, init),
    ) as typeof fetch;

    try {
      await open();
      await click(byTestId('song-keep-year')[0]);
      expect(calls.filter(({ method }) => method === 'PUT')).toEqual([
        { url: '/api/host/songs/T1/year', method: 'PUT', body: { year: 2006 } },
      ]);
      expect(byTestId('songs-action-problem')[0].textContent).toContain('tylko do odczytu');
    } finally {
      PAGE.items[0] = song('T1', 'Baśka');
    }
  });
  it('sends one year write at a time: a second click while the first write runs sends nothing', async () => {
    PAGE.items[0] = { ...PAGE.items[0], unsure: true, isChecked: true, proposedMusicBrainz: 1999 };
    let finish = (): void => undefined;
    globalThis.fetch = jest.fn((input: RequestInfo | URL, init?: RequestInit) =>
      init?.method === 'PUT'
        ? fakeFetch(input, init).then(
            (res) =>
              new Promise<Response>((resolve) => {
                finish = () => resolve(res);
              }),
          )
        : fakeFetch(input, init),
    ) as typeof fetch;
    const puts = (): Call[] => calls.filter(({ method }) => method === 'PUT');

    try {
      await open();
      await click(byTestId('song-keep-year')[0]);
      await click(byTestId('song-use-year')[0]);
      expect(puts()).toHaveLength(1);

      await act(async () => finish());
      await click(byTestId('song-keep-year')[0]);
      expect(puts()).toHaveLength(2);
    } finally {
      PAGE.items[0] = song('T1', 'Baśka');
    }
  });
});
