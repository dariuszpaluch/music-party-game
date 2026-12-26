/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import type { SongRow, SongsPage } from '../../../shared/songs';
import type { YearAiState, YearCheckStatus, YearProviderWork } from '../../../shared/years';
import { mount, typeInto, type Mounted } from '../../testing/mount';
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
  matchingIds: ['T1', 'T2', 'T3'],
  total: 3,
  tabCounts: { all: 3, on: 3, off: 0, confirmed: 1, unconfirmed: 2, unsure: 0 },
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
  reachedAiLimit: null,
  providers: { musicBrainz: { state: 'idle', current: null }, ai: { state: 'idle', current: null } },
  queued: [],
  run: { done: 0, left: 0 },
};

const SEARCH_WAIT_MS = 300;

type Call = { url: string; method: string; body: unknown };

let screen: Mounted;
let calls: Call[];
let job: YearCheckStatus;
let ai: YearAiState;
let scrollToEnd: () => void;

const answer = (body: unknown): Response => ({ ok: true, status: 200, json: () => Promise.resolve(body) }) as Response;

const fakeFetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = String(input);
  const method = init?.method ?? 'GET';
  calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });

  if (url.startsWith('/api/host/years')) {
    return Promise.resolve(answer({ job, ai }));
  }

  return Promise.resolve(method === 'GET' ? answer(PAGE) : ({ ok: true, status: 204 } as Response));
};

const untilAbort = (response: Promise<Response>, signal?: AbortSignal | null): Promise<Response> =>
  new Promise((resolve, reject) => {
    signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    response.then(resolve, reject);
  });

const allByTestId = <T extends HTMLElement>(testId: string): T[] => [
  ...screen.container.querySelectorAll<T>(`[data-testid="${testId}"]`),
];
const posts = (): Call[] => calls.filter(({ method }) => method === 'POST');

const click = async (element: HTMLElement): Promise<void> => {
  await act(async () => element.click());
};

const open = async (): Promise<void> => {
  screen = mount(<SongListScreen onClose={() => undefined} />);
  await act(async () => undefined);
};

describe('SongListScreen', () => {
  beforeAll(() => {
    Object.assign(globalThis, {
      IntersectionObserver: class {
        constructor(private readonly onChange: (entries: { isIntersecting: boolean }[]) => void) {}
        observe = (): void => {
          scrollToEnd = () => this.onChange([{ isIntersecting: true }]);
        };
        disconnect = (): void => {
          scrollToEnd = () => undefined;
        };
      },
    });
  });

  beforeEach(() => {
    calls = [];
    job = IDLE;
    ai = 'on';
    scrollToEnd = () => undefined;
    globalThis.fetch = jest.fn(fakeFetch) as typeof fetch;
  });

  it('starts no Year check by itself when it opens', async () => {
    await open();
    expect(allByTestId('song-row')).toHaveLength(3);
    expect(posts()).toEqual([]);
    expect(allByTestId('year-check-progress')).toEqual([]);
  });

  it('switches off, switches on and checks the years of the ticked songs only, in the order of the list', async () => {
    await open();
    expect(allByTestId('selected-songs-bar')).toEqual([]);
    const [first, , third] = allByTestId<HTMLInputElement>('song-select');
    await click(third);
    await click(first);
    expect(allByTestId('songs-selected')[0].textContent).toBe('2 zaznaczone');

    await click(allByTestId('songs-switch-off')[0]);
    await click(allByTestId('songs-switch-on')[0]);
    await click(allByTestId('songs-check-years')[0]);
    expect(posts()).toEqual([
      { url: '/api/host/songs/switch', method: 'POST', body: { spotifyIds: ['T1', 'T3'], switchedOn: false } },
      { url: '/api/host/songs/switch', method: 'POST', body: { spotifyIds: ['T1', 'T3'], switchedOn: true } },
      { url: '/api/host/years/check', method: 'POST', body: { spotifyIds: ['T1', 'T3'] } },
    ]);
  });

  it('keeps a selection made right after the list opens', async () => {
    await open();
    await click(allByTestId('song-select')[0]);
    await act(() => new Promise((resolve) => setTimeout(resolve, SEARCH_WAIT_MS)));
    expect(allByTestId('songs-selected')[0].textContent).toBe('1 zaznaczona');
  });

  it('ticks every visible song from the header, and clears them again', async () => {
    await open();
    const all = allByTestId<HTMLInputElement>('songs-select-all')[0];
    await click(allByTestId<HTMLInputElement>('song-select')[1]);
    expect(all.indeterminate).toBe(true);

    await click(all);
    expect(allByTestId<HTMLInputElement>('song-select').map(({ checked }) => checked)).toEqual([true, true, true]);
    expect(all).toMatchObject({ checked: true, indeterminate: false });

    await click(all);
    expect(allByTestId<HTMLInputElement>('song-select').map(({ checked }) => checked)).toEqual([false, false, false]);
    expect(allByTestId('selected-songs-bar')).toEqual([]);
  });

  it('starts the Year check of the Collection filter, whatever the tab', async () => {
    await open();
    expect(allByTestId('songs-check-collection')[0].textContent).toBe('Sprawdź lata (2)');
    await click(allByTestId('songs-check-collection')[0]);
    await click(
      [...screen.container.querySelectorAll<HTMLElement>('[role="radio"]')].find(
        ({ textContent }) => textContent === 'Wyłączone0',
      )!,
    );
    const filter = allByTestId<HTMLSelectElement>('songs-collection')[0];

    for (const value of ['fx-mixed', 'all']) {
      await act(async () => {
        filter.value = value;
        filter.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await click(allByTestId('songs-check-collection')[0]);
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
      expect(allByTestId('song-row')).toHaveLength(3);
      expect(allByTestId('songs-check-collection')).toEqual([]);
    } finally {
      PAGE.toCheck = 2;
    }
  });

  it('shows the Collection column only when the filter covers more than one Collection', async () => {
    await open();
    expect(allByTestId('song-collection')).toEqual([]);
    screen.unmount();
    PAGE.picked.push('fx-sunny');

    try {
      await open();
      expect(allByTestId('song-collection').map(({ textContent }) => textContent)).toEqual(['Mixed', 'Mixed', 'Mixed']);
    } finally {
      PAGE.picked.pop();
    }
  });

  const working = (state: YearProviderWork['state'], spotifyId: string): YearProviderWork => ({
    state,
    current: { spotifyId, title: spotifyId, artist: 'Band' },
  });

  it('shows the songs of the run, done and left, only while a check runs', async () => {
    const providers = { ...IDLE.providers, ai: working('asking', 'T1') };
    job = { ...IDLE, running: true, total: 90, done: 40, providers, queued: ['T2'], run: { done: 1, left: 2 } };
    await open();
    expect(allByTestId('year-check-progress')[0].textContent).toContain('Sprawdzam rok (AI) · gotowe: 1 · zostało: 2');
    expect(screen.container.querySelector('[role="progressbar"]')?.getAttribute('aria-valuemax')).toBe('3');
    expect(allByTestId('years-band')).toEqual([]);
  });

  it('says that MusicBrainz is busy while the check asks it again', async () => {
    const providers = { ...IDLE.providers, musicBrainz: working('retrying', 'T1') };
    job = { ...IDLE, running: true, providers, run: { done: 1, left: 2 } };
    await open();
    expect(allByTestId('year-check-progress')[0].textContent).toContain(
      'MusicBrainz jest zajęty, ponawiam · gotowe: 1',
    );
    const stopButton = allByTestId('years-stop')[0];
    expect(stopButton.textContent).toBe('Zatrzymaj');
    expect(stopButton.querySelector('svg')).toBeNull();
  });

  it('names both providers, and marks the song of each one and the queue', async () => {
    const providers = { musicBrainz: working('asking', 'T1'), ai: working('asking', 'T2') };
    job = { ...IDLE, running: true, providers, queued: ['T3'], run: { done: 0, left: 3 } };
    await open();
    expect(allByTestId('year-check-progress')[0].textContent).toContain('Sprawdzam rok (MusicBrainz + AI) · gotowe: 0');
    expect(allByTestId('song-source').map(({ textContent }) => textContent)).toEqual([
      'Sprawdzam…',
      'Sprawdzam…',
      'W kolejce',
    ]);
  });

  it('asks at the AI limit if AI may go on, also while MusicBrainz is busy', async () => {
    const providers = { ...IDLE.providers, musicBrainz: working('retrying', 'T1') };
    job = { ...IDLE, running: true, providers, reachedAiLimit: 100, run: { done: 23, left: 110 } };
    await open();
    expect(allByTestId('ai-limit-question')[0].textContent).toContain('limitu pytań (100)');
    await click(allByTestId('ai-limit-more')[0]);
    expect(calls.filter(({ method }) => method === 'POST').map(({ url }) => url)).toEqual(['/api/host/years/more-ai']);
  });

  it.each<[string, YearAiState, Partial<YearCheckStatus>, string | undefined]>([
    ['it has no key', 'no-api-key', {}, 'AI wyłączone'],
    ['it failed', 'on', { stopped: 'ai-failed' }, 'AI: błąd'],
    ['it reached the limit', 'on', { reachedAiLimit: 100 }, 'AI: limit pytań'],
    ['it has nothing to ask', 'on', {}, undefined],
  ])('says why AI asks nothing during a check: %s', async (_, aiState, changes, text) => {
    ai = aiState;
    job = { ...IDLE, running: true, ...changes };
    await open();
    expect(allByTestId('year-check-ai-idle')[0]?.textContent).toBe(text);
  });

  it('says that AI works while MusicBrainz is busy', async () => {
    const providers = { musicBrainz: working('retrying', 'T1'), ai: working('asking', 'T2') };
    job = { ...IDLE, running: true, providers, run: { done: 1, left: 2 } };
    await open();
    expect(allByTestId('year-check-progress')[0].textContent).toContain(
      'MusicBrainz jest zajęty, ponawiam · AI sprawdza · gotowe: 1 · zostało: 2',
    );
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
      await click(allByTestId('song-keep-year')[0]);
      expect(calls.filter(({ method }) => method === 'PUT')).toEqual([
        { url: '/api/host/songs/T1/year', method: 'PUT', body: { year: 2006 } },
      ]);
      expect(allByTestId('songs-action-problem')[0].textContent).toContain('tylko do odczytu');
    } finally {
      PAGE.items[0] = song('T1', 'Baśka');
    }
  });

  it('saves an edit with the Collection that gave the row its title and artist', async () => {
    PAGE.items[0] = { ...PAGE.items[0], collections: ['fx-mixed', 'fx-oldies'] };

    try {
      await open();
      await click(allByTestId('song-edit')[0]);
      await click(allByTestId('song-edit-save')[0]);
      expect(calls.filter(({ method }) => method === 'PUT')).toEqual([
        {
          url: '/api/host/songs/T1',
          method: 'PUT',
          body: { title: 'Baśka', artist: 'Wilki', year: 2006, collection: 'fx-mixed' },
        },
      ]);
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
      await click(allByTestId('song-keep-year')[0]);
      await click(allByTestId('song-use-year')[0]);
      expect(puts()).toHaveLength(1);

      await act(async () => finish());
      await click(allByTestId('song-keep-year')[0]);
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
    const pageOf = (items: SongRow[], toCheck = 2): SongsPage => ({
      ...PAGE,
      items,
      matchingIds: items.map(({ spotifyId }) => spotifyId),
      total: items.length,
      toCheck,
    });
    const filter = (): HTMLSelectElement => allByTestId<HTMLSelectElement>('songs-collection')[0];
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

        return String(input).startsWith('/api/host/songs?')
          ? recorded.then(() => untilAbort(answerPage(String(input)), init?.signal))
          : recorded;
      }) as typeof fetch;
    });

    const chooseFilter = (value: string): Promise<void> =>
      act(async () => {
        filter().value = value;
        filter().dispatchEvent(new Event('change', { bubbles: true }));
      });

    describe('while it waits for the songs', () => {
      const LOAD_FAILED = 'Nie udało się wczytać listy. Spróbuj ponownie.';
      const EMPTY = 'Brak piosenek dla tych filtrów.';
      const shown = () => ({
        songs: allByTestId('song-select').map((checkbox) => checkbox.getAttribute('aria-label')?.slice(-2)),
        count: allByTestId('songs-count')[0]?.textContent,
        range: allByTestId('songs-range')[0].textContent,
        filters: [...filter().options].map(({ textContent }) => textContent),
        unsureTab: [...screen.container.querySelectorAll('[role="radio"]')].at(-1)!.textContent,
        canCheck: allByTestId('songs-check-collection').length > 0,
        canSelectAll: allByTestId('songs-select-all')[0].matches(':enabled'),
        isEmptyTextShown: screen.container.textContent!.includes(EMPTY),
        problem: allByTestId('songs-problem')[0]?.textContent,
      });
      const BEFORE_FIRST_LOAD = {
        songs: [],
        count: undefined,
        range: '',
        filters: ['Wybrane kolekcje (0)', 'Wszystkie kolekcje'],
        unsureTab: 'Niepewne',
        canCheck: false,
        canSelectAll: false,
        isEmptyTextShown: false,
        problem: undefined,
      };
      const LOADED = {
        songs: ['T1', 'T2', 'T3'],
        count: '3 piosenki · 0 wyłączonych',
        range: 'Pokazano 1–3 z 3',
        filters: ['Wybrane kolekcje (1)', 'Mixed', 'Wszystkie kolekcje'],
        unsureTab: 'Niepewne0',
        canCheck: true,
        canSelectAll: true,
        isEmptyTextShown: false,
        problem: undefined,
      };

      it('shows the frame with no songs before the first answer, and also when that answer fails', async () => {
        let fail = (): void => undefined;
        answerPage = () =>
          new Promise((_, reject) => {
            fail = () => reject(new Error('offline'));
          });
        await open();
        expect(shown()).toEqual(BEFORE_FIRST_LOAD);
        await act(async () => fail());
        expect(shown()).toEqual({ ...BEFORE_FIRST_LOAD, problem: LOAD_FAILED });
      });

      it('keeps the songs when a later load fails, and drops the problem after the next good one', async () => {
        await open();
        expect(shown()).toEqual(LOADED);
        answerPage = () => Promise.reject(new Error('offline'));
        await click(allByTestId('song-switch')[0]);
        expect(shown()).toEqual({ ...LOADED, problem: LOAD_FAILED });
        answerPage = () => Promise.resolve(answer(page));
        await click(allByTestId('song-switch')[0]);
        expect(shown()).toEqual(LOADED);
      });

      it('says that no song fits the filters', async () => {
        page = pageOf([]);
        await open();
        expect(shown()).toEqual({ ...LOADED, songs: [], range: '', canSelectAll: false, isEmptyTextShown: true });
      });

      it('keeps the old songs in the same list until the answer to the last filter change', async () => {
        await open();
        const list = screen.container.querySelector('section');
        const finish: Record<string, (items: SongRow[]) => void> = {};
        answerPage = (url) =>
          new Promise((resolve) => {
            const collection = new URL(url, 'http://tv.test').searchParams.get('collection')!;
            finish[collection] = (items) => resolve(answer(pageOf(items)));
          });
        await chooseFilter('fx-mixed');
        await chooseFilter('all');
        expect(shown()).toEqual({ ...LOADED, canCheck: false });
        await act(async () => finish.all([song('T8', 'T8')]));
        await act(async () => finish['fx-mixed']([song('T9', 'T9')]));
        expect(shown().songs).toEqual(['T8']);
        expect(screen.container.querySelector('section')).toBe(list);
      });

      it('keeps the focus and the text of the search when the songs come', async () => {
        let finish = (): void => undefined;
        answerPage = () =>
          new Promise((resolve) => {
            finish = () => resolve(answer(page));
          });
        await open();
        const search = allByTestId<HTMLInputElement>('songs-search')[0];
        search.focus();
        typeInto(search, 'T');
        await act(async () => finish());
        expect(shown().songs).toEqual(['T1', 'T2', 'T3']);
        expect(document.activeElement).toBe(search);
        expect(allByTestId<HTMLInputElement>('songs-search')[0].value).toBe('T');
      });

      it('sends no search when the window closes before the wait ends', async () => {
        await open();
        typeInto(allByTestId<HTMLInputElement>('songs-search')[0], 'T');
        calls = [];
        screen.unmount();
        await act(() => new Promise((resolve) => setTimeout(resolve, SEARCH_WAIT_MS)));
        expect(calls).toEqual([]);
      });
    });

    describe('with more songs than one page', () => {
      const allSongs = Array.from({ length: 120 }, (_, index) => song(`T${index + 1}`, `Song ${index + 1}`));
      const listQueries = (): (string | null)[][] =>
        calls
          .filter(({ url }) => url.startsWith('/api/host/songs?'))
          .map(({ url }) => new URL(url, 'http://tv.test').searchParams)
          .map((params) => [params.get('q'), params.get('limit')]);

      beforeEach(() => {
        answerPage = (url) => {
          const limit = Number(new URL(url, 'http://tv.test').searchParams.get('limit'));

          return Promise.resolve(answer({ ...pageOf(allSongs), items: allSongs.slice(0, limit) }));
        };
      });

      it('ticks all songs of the filters from the header, also the ones that are not loaded', async () => {
        await open();
        const all = allByTestId<HTMLInputElement>('songs-select-all')[0];
        await click(all);
        expect(allByTestId('song-row')).toHaveLength(50);
        expect(allByTestId('songs-selected')[0].textContent).toBe('120 zaznaczonych');
        expect(all).toMatchObject({ checked: true, indeterminate: false });

        await click(allByTestId('songs-switch-off')[0]);
        const spotifyIds = allSongs.map(({ spotifyId }) => spotifyId);
        expect(posts()).toEqual([
          { url: '/api/host/songs/switch', method: 'POST', body: { spotifyIds, switchedOn: false } },
        ]);

        await act(async () => scrollToEnd());
        expect(allByTestId<HTMLInputElement>('song-select').filter(({ checked }) => checked)).toHaveLength(100);
        await click(allByTestId('song-select')[0]);
        expect(all.indeterminate).toBe(true);
        expect(allByTestId('songs-selected')[0].textContent).toBe('119 zaznaczonych');
      });

      it('loads more songs at each scroll to the end, until it shows all', async () => {
        const shownSongs = (): (string | null)[] =>
          allByTestId('song-select').map((checkbox) => checkbox.getAttribute('aria-label'));
        const labelsOfFirst = (count: number): string[] =>
          allSongs.slice(0, count).map(({ title }) => `Zaznacz: ${title}`);

        await open();
        expect(allByTestId('songs-range')[0].textContent).toBe('Pokazano 1–50 z 120');
        expect(shownSongs()).toEqual(labelsOfFirst(50));
        await act(async () => scrollToEnd());
        expect(allByTestId('songs-range')[0].textContent).toBe('Pokazano 1–100 z 120');
        expect(shownSongs()).toEqual(labelsOfFirst(100));
        await act(async () => scrollToEnd());
        expect(allByTestId('songs-range')[0].textContent).toBe('Pokazano 1–120 z 120');
        expect(shownSongs()).toEqual(labelsOfFirst(120));
        expect(allByTestId('songs-more')).toEqual([]);
      });

      it('goes back to the first rows with no selected songs at once, before the search waits for the typing', async () => {
        await open();
        await act(async () => scrollToEnd());
        await click(allByTestId('song-select')[0]);
        calls = [];
        typeInto(allByTestId<HTMLInputElement>('songs-search')[0], 'Song');
        expect(allByTestId('selected-songs-bar')).toEqual([]);
        expect(listQueries()).toEqual([['', '50']]);
        await act(() => new Promise((resolve) => setTimeout(resolve, SEARCH_WAIT_MS)));
        expect(listQueries()).toEqual([
          ['', '50'],
          ['Song', '50'],
        ]);
      });
    });

    it('takes no second click of a double-click on the row that moved under the mouse', async () => {
      await open();

      answerPut = () => {
        page = pageOf([unsureSong('T2'), unsureSong('T3')]);

        return Promise.resolve({ ok: true, status: 204 } as Response);
      };

      await click(allByTestId('song-keep-year')[0]);
      expect(allByTestId('song-row')).toHaveLength(2);
      expect([...allByTestId('song-keep-year'), ...allByTestId('song-use-year')].every(isLocked)).toBe(true);
      await click(allByTestId('song-keep-year')[0]);
      expect(puts()).toEqual(['/api/host/songs/T1/year']);

      await settle();
      expect(allByTestId('song-keep-year').some(isLocked)).toBe(false);
      await click(allByTestId('song-keep-year')[0]);
      expect(puts()).toEqual(['/api/host/songs/T1/year', '/api/host/songs/T2/year']);
    });

    it('disables the year buttons for a moment when a row above gets its own year buttons', async () => {
      page = pageOf([song('T1', 'T1'), unsureSong('T2')]);
      await open();
      page = pageOf([unsureSong('T1'), unsureSong('T2')]);
      await click(allByTestId('song-switch')[0]);
      expect(allByTestId('song-keep-year').map(isLocked)).toEqual([true, true]);
      await settle();
      expect(allByTestId('song-keep-year').map(isLocked)).toEqual([false, false]);
    });

    it('disables the year buttons of every row during a save, and the clicked one keeps the focus', async () => {
      let finish = (): void => undefined;
      answerPut = () =>
        new Promise((resolve) => {
          finish = () => resolve({ ok: true, status: 204 } as Response);
        });
      await open();
      allByTestId('song-keep-year')[0].focus();
      await click(allByTestId('song-keep-year')[0]);
      expect(allByTestId('song-keep-year').map(isLocked)).toEqual([true, true, true]);
      expect(document.activeElement).toBe(allByTestId('song-keep-year')[0]);
      await act(async () => finish());
      expect(allByTestId('song-keep-year').map(isLocked)).toEqual([false, false, false]);
    });

    it.each<[string, SongRow[], string]>([
      ['the row, when it stays', [song('T1', 'T1'), unsureSong('T2')], 'T1'],
      ['the next row, when the row leaves the tab', [unsureSong('T2')], 'T2'],
    ])('moves the focus after a year choice to %s', async (_, items, focused) => {
      page = pageOf([unsureSong('T1'), unsureSong('T2')]);
      await open();
      page = pageOf(items);
      allByTestId('song-keep-year')[0].focus();
      await click(allByTestId('song-keep-year')[0]);
      expect(document.activeElement?.getAttribute('aria-label')).toBe(`Zaznacz: ${focused}`);
    });

    it('moves the focus to the filter after a year choice that empties the list, and after a check start', async () => {
      page = pageOf([unsureSong('T1')]);
      await open();
      page = pageOf([]);
      allByTestId('song-keep-year')[0].focus();
      await click(allByTestId('song-keep-year')[0]);
      expect(document.activeElement).toBe(filter());

      page = pageOf([], 0);
      allByTestId('songs-check-collection')[0].focus();
      await click(allByTestId('songs-check-collection')[0]);
      expect(allByTestId('songs-check-collection')).toEqual([]);
      expect(document.activeElement).toBe(filter());
    });

    it('shows the check button only when the loaded page is of the selected filter, and names the filter', async () => {
      await open();
      expect(allByTestId('songs-check-collection')[0].getAttribute('aria-label')).toBe(
        'Sprawdź lata (2): Wybrane kolekcje (1)',
      );
      let finish = (): void => undefined;
      answerPage = () =>
        new Promise((resolve) => {
          finish = () => resolve(answer({ ...page, toCheck: 7 }));
        });
      await chooseFilter('all');
      expect(allByTestId('songs-check-collection')).toEqual([]);
      await act(async () => finish());
      expect(allByTestId('songs-check-collection')[0].getAttribute('aria-label')).toBe(
        'Sprawdź lata (7): Wszystkie kolekcje',
      );
    });

    it('shows the new year in the open editor when the check settles the song and it leaves the tab', async () => {
      page = pageOf([unsureSong('T1'), unsureSong('T2')]);
      await open();
      await click(allByTestId('song-edit')[0]);
      expect(calls.at(-1)!.url).toContain('edited=T1');
      page = { ...pageOf([unsureSong('T2')]), edited: { ...song('T1', 'T1'), year: 1973, source: 'auto-confirmed' } };
      await click(allByTestId('song-switch')[1]);
      expect(allByTestId<HTMLInputElement>('song-edit-year')[0].value).toBe('1973');
    });

    it('checks the song of the open editor, and offers the years that came back', async () => {
      page = pageOf([song('T1', 'T1'), song('T2', 'T2')]);
      await open();
      await click(allByTestId('song-edit')[0]);
      page = pageOf([unsureSong('T1'), song('T2', 'T2')]);
      const editor = allByTestId('song-edit-dialog')[0];
      await click(editor.querySelector<HTMLElement>('[data-testid="song-check"]')!);
      expect(posts()).toEqual([{ url: '/api/host/years/check', method: 'POST', body: { spotifyIds: ['T1'] } }]);
      expect(editor.querySelector('[data-testid="song-edit-status"]')!.textContent).toBe('niepewny');
      expect(editor.querySelector('[data-testid="song-use-year"]')!.textContent).toBe('1999 · MusicBrainz');
    });

    it('reads the list again after a check start that begins no run', async () => {
      await open();
      page = { ...page, toCheck: 0 };
      await click(allByTestId('songs-check-collection')[0]);
      expect(allByTestId('songs-check-collection')).toEqual([]);
    });
  });
});
