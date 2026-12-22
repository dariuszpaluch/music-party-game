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
  provider: null,
  isRetrying: false,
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

  it('shows the Collection column only when the filter covers more than one Collection', async () => {
    await open();
    expect(byTestId('song-collection')).toEqual([]);
    act(() => root.unmount());
    root = createRoot(container);
    PAGE.picked.push('fx-sunny');

    try {
      await open();
      expect(byTestId('song-collection').map(({ textContent }) => textContent)).toEqual(['Mixed', 'Mixed', 'Mixed']);
    } finally {
      PAGE.picked.pop();
    }
  });

  it('shows the songs of the run, done and left, only while a check runs', async () => {
    job = { ...IDLE, running: true, total: 90, done: 40, provider: 'ai', queued: ['T2'], run: { done: 1, left: 2 } };
    await open();
    expect(byTestId('year-check-progress')[0].textContent).toContain('Sprawdzam rok (AI) · gotowe: 1 · zostało: 2');
    expect(container.querySelector('[role="progressbar"]')?.getAttribute('aria-valuemax')).toBe('3');
    expect(byTestId('years-band')).toEqual([]);
  });

  it('says that MusicBrainz is busy while the check asks it again', async () => {
    job = { ...IDLE, running: true, provider: 'musicBrainz', isRetrying: true, run: { done: 1, left: 2 } };
    await open();
    expect(byTestId('year-check-progress')[0].textContent).toContain('MusicBrainz jest zajęty, ponawiam');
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

  describe('when the list changes', () => {
    const SETTLE_MS = 600;
    const unsureSong = (spotifyId: string): SongRow => ({
      ...song(spotifyId, spotifyId),
      unsure: true,
      isChecked: true,
      proposedMusicBrainz: 1999,
    });
    const pageOf = (items: SongRow[], toCheck = 2): SongsPage => ({ ...PAGE, items, total: items.length, toCheck });
    const filter = (): HTMLSelectElement => byTestId<HTMLSelectElement>('songs-collection')[0];
    const puts = (): string[] => calls.filter(({ method }) => method === 'PUT').map(({ url }) => url);
    const isLocked = (button: HTMLElement): boolean => button.getAttribute('aria-disabled') === 'true';
    const settle = (): Promise<unknown> => act(() => new Promise((resolve) => setTimeout(resolve, SETTLE_MS)));

    let page: SongsPage;
    let answerPage: (url: string) => Promise<Response>;
    let answerPut: () => Promise<Response>;

    beforeEach(() => {
      page = pageOf([unsureSong('T1'), unsureSong('T2'), unsureSong('T3')]);
      answerPage = () => Promise.resolve(answer(page));
      answerPut = () => Promise.resolve({ ok: true, status: 204 } as Response);
      globalThis.fetch = jest.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const recorded = fakeFetch(input, init);

        if (init?.method === 'PUT') {
          return recorded.then(answerPut);
        }

        return String(input).startsWith('/api/host/songs?') ? recorded.then(() => answerPage(String(input))) : recorded;
      }) as typeof fetch;
    });

    const chooseFilter = (value: string): Promise<void> =>
      act(async () => {
        filter().value = value;
        filter().dispatchEvent(new Event('change', { bubbles: true }));
      });

    it('takes no second click of a double-click on the row that moved under the mouse', async () => {
      await open();

      answerPut = () => {
        page = pageOf([unsureSong('T2'), unsureSong('T3')]);

        return Promise.resolve({ ok: true, status: 204 } as Response);
      };

      await click(byTestId('song-keep-year')[0]);
      expect(byTestId('song-row')).toHaveLength(2);
      expect([...byTestId('song-keep-year'), ...byTestId('song-use-year')].every(isLocked)).toBe(true);
      await click(byTestId('song-keep-year')[0]);
      expect(puts()).toEqual(['/api/host/songs/T1/year']);

      await settle();
      expect(byTestId('song-keep-year').some(isLocked)).toBe(false);
      await click(byTestId('song-keep-year')[0]);
      expect(puts()).toEqual(['/api/host/songs/T1/year', '/api/host/songs/T2/year']);
    });

    it('disables the year buttons for a moment when a row above gets its own year buttons', async () => {
      page = pageOf([song('T1', 'T1'), unsureSong('T2')]);
      await open();
      page = pageOf([unsureSong('T1'), unsureSong('T2')]);
      await click(byTestId('song-switch')[0]);
      expect(byTestId('song-keep-year').map(isLocked)).toEqual([true, true]);
      await settle();
      expect(byTestId('song-keep-year').map(isLocked)).toEqual([false, false]);
    });

    it('disables the year buttons of every row during a save, and the clicked one keeps the focus', async () => {
      let finish = (): void => undefined;
      answerPut = () =>
        new Promise((resolve) => {
          finish = () => resolve({ ok: true, status: 204 } as Response);
        });
      await open();
      byTestId('song-keep-year')[0].focus();
      await click(byTestId('song-keep-year')[0]);
      expect(byTestId('song-keep-year').map(isLocked)).toEqual([true, true, true]);
      expect(document.activeElement).toBe(byTestId('song-keep-year')[0]);
      await act(async () => finish());
      expect(byTestId('song-keep-year').map(isLocked)).toEqual([false, false, false]);
    });

    it.each<[string, SongRow[], string]>([
      ['the row, when it stays', [song('T1', 'T1'), unsureSong('T2')], 'T1'],
      ['the next row, when the row leaves the tab', [unsureSong('T2')], 'T2'],
    ])('moves the focus after a year choice to %s', async (_, items, focused) => {
      page = pageOf([unsureSong('T1'), unsureSong('T2')]);
      await open();
      page = pageOf(items);
      byTestId('song-keep-year')[0].focus();
      await click(byTestId('song-keep-year')[0]);
      expect(document.activeElement?.getAttribute('aria-label')).toBe(`Zaznacz: ${focused}`);
    });

    it('moves the focus to the filter after a year choice that empties the list, and after a check start', async () => {
      page = pageOf([unsureSong('T1')]);
      await open();
      page = pageOf([]);
      byTestId('song-keep-year')[0].focus();
      await click(byTestId('song-keep-year')[0]);
      expect(document.activeElement).toBe(filter());

      page = pageOf([], 0);
      byTestId('songs-check-collection')[0].focus();
      await click(byTestId('songs-check-collection')[0]);
      expect(byTestId('songs-check-collection')).toEqual([]);
      expect(document.activeElement).toBe(filter());
    });

    it('shows the check button only when the loaded page is of the selected filter, and names the filter', async () => {
      await open();
      expect(byTestId('songs-check-collection')[0].getAttribute('aria-label')).toBe(
        'Sprawdź lata (2): Wybrane kolekcje (1)',
      );
      let finish = (): void => undefined;
      answerPage = () =>
        new Promise((resolve) => {
          finish = () => resolve(answer({ ...page, toCheck: 7 }));
        });
      await chooseFilter('all');
      expect(byTestId('songs-check-collection')).toEqual([]);
      await act(async () => finish());
      expect(byTestId('songs-check-collection')[0].getAttribute('aria-label')).toBe(
        'Sprawdź lata (7): Wszystkie kolekcje',
      );
    });

    it('shows the new year in the open editor when the check settles the song and it leaves the tab', async () => {
      page = pageOf([unsureSong('T1'), unsureSong('T2')]);
      await open();
      await click(byTestId('song-edit')[0]);
      expect(calls.at(-1)!.url).toContain('edited=T1');
      page = { ...pageOf([unsureSong('T2')]), edited: { ...song('T1', 'T1'), year: 1973, source: 'auto-confirmed' } };
      await click(byTestId('song-switch')[1]);
      expect(byTestId<HTMLInputElement>('song-edit-year')[0].value).toBe('1973');
    });

    it('checks the song of the open editor, and offers the years that came back', async () => {
      page = pageOf([song('T1', 'T1'), song('T2', 'T2')]);
      await open();
      await click(byTestId('song-edit')[0]);
      page = pageOf([unsureSong('T1'), song('T2', 'T2')]);
      const editor = byTestId('song-edit-dialog')[0];
      await click(editor.querySelector<HTMLElement>('[data-testid="song-check"]')!);
      expect(posts()).toEqual([{ url: '/api/host/years/check', method: 'POST', body: { spotifyIds: ['T1'] } }]);
      expect(editor.querySelector('[data-testid="song-edit-status"]')!.textContent).toBe('niepewny');
      expect(editor.querySelector('[data-testid="song-use-year"]')!.textContent).toBe('1999 · MusicBrainz');
    });

    it('reads the list again after a check start that begins no run', async () => {
      await open();
      page = { ...page, toCheck: 0 };
      await click(byTestId('songs-check-collection')[0]);
      expect(byTestId('songs-check-collection')).toEqual([]);
    });
  });
});
