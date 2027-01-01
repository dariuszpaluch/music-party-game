import type { Locator, Page } from '@playwright/test';

import {
  makeReveal,
  makeRevealedTurn,
  makeStealingTurn,
  makeTurn,
  makeUnansweredReveal,
} from '../src/frontend/testing/viewFixtures';
import { AVATARS } from '../src/shared/avatars';
import type {
  AnsweredRevealView,
  AskStep,
  ClockName,
  ClockView,
  PlacingClock,
  PlayingTvView,
  PublicCard,
  RevealView,
  StealingClock,
  StealWindow,
  TableView,
  TvPlayer,
} from '../src/shared/game';
import { ANSWER_MAX_LENGTH, DEFAULT_SETTINGS, PLAYER_COLORS } from '../src/shared/game';
import { expect, test } from './support';

const PLAYER_ROWS = [
  ['Tomek', 4, 1],
  ['Marta', 5, 0],
  ['Wmmmmmmmmm', 4, 2],
  ['Darek', 3, 5],
  ['Ania', 2, 1],
  ['Bartek', 2, 3],
  ['Kasia', 3, 2],
  ['Ola', 7, 3],
  ['Zosia', 1, 2],
] as const;

const cards = (count: number): PublicCard[] =>
  Array.from({ length: count }, (_, i) => ({ title: `Piosenka ${i}`, artist: 'Wykonawca', year: 1970 + i * 3 }));

const players = (activeCards: number, activePhone = true): TvPlayer[] =>
  PLAYER_ROWS.map(([name, count, tokens], i) => ({
    id: name.toLowerCase(),
    name,
    color: PLAYER_COLORS[i],
    avatar: AVATARS[i],
    phone: name !== 'Kasia' || activePhone,
    tokens,
    timeline: cards(name === 'Kasia' ? activeCards : count),
    stats: { steals: 0, right: 0 },
    canSkipSong: false,
    canTrade: false,
    canSteal: false,
    away: false,
  }));

const view = ({
  activeCards = 3,
  confirmedSelection = null,
  selection = null,
  steal = null,
  position = 2,
  thiefClock = null,
  clock = null,
  ask = null,
  paused = false,
  activePhone = true,
}: {
  activeCards?: number;
  confirmedSelection?: number | null;
  selection?: number | null;
  steal?: StealWindow | null;
  /** The Position of the Answer, for a Steal window. */
  position?: number;
  thiefClock?: ClockView<StealingClock> | null;
  clock?: ClockView<PlacingClock> | null;
  ask?: AskStep | null;
  paused?: boolean;
  activePhone?: boolean;
}): PlayingTvView => {
  const list = players(activeCards, activePhone);
  const playerAfterKasia = list[list.findIndex(({ id }) => id === 'kasia') + 1].id;
  const table: TableView = {
    paused,
    turnSkip: [],
    round: 4,
    target: 10,
    order: list.map(({ id }) => id),
    collections: [],
    turn: steal
      ? makeStealingTurn({ playerId: 'kasia', position, steal, clock: thiefClock, ask })
      : makeTurn({ playerId: 'kasia', confirmedSelection, selection, clock, ask }),
    trade: null,
    lastRound: false,
    tieBreak: null,
  };

  return {
    phase: 'playing',
    undo: null,
    players: list,
    table,
    turnId: 'x',
    problem: null,
    songDurationMs: null,
    songPlayId: null,
    hostDataVersions: { collections: 'v1', music: 'v1' },
    revealedSpotifyId: null,
    target: 10,
    settings: DEFAULT_SETTINGS,
    standings: null,
    next: { kind: 'turn', playerId: playerAfterKasia },
    canOmitSong: true,
    introId: null,
  };
};

const withTokens = (tvView: PlayingTvView, tokens: number): PlayingTvView => ({
  ...tvView,
  players: tvView.players.map((player) => ({ ...player, tokens })),
});

const showTurn = async (tv: Page, tvView: PlayingTvView, size = { width: 1440, height: 810 }): Promise<void> => {
  await tv.setViewportSize(size);
  await tv.route('**/api/host/events', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: `event: view\ndata: ${JSON.stringify(tvView)}\n\n`,
    }),
  );
  await tv.reload();
  await expect(tv.getByTestId('tv-game')).toBeVisible();
};

const STEAL_WINDOW: StealWindow = {
  remainingMs: 6_000,
  frozen: false,
  durationMs: 10_000,
  confirmedSelections: [],
  thief: { playerId: 'tomek', selecting: false, selection: null },
  passed: [],
};

const clockOf = <Name extends ClockName>(name: Name, remaining: number, duration: number): ClockView<Name> => ({
  name,
  remainingMs: remaining,
  frozen: false,
  durationMs: duration,
});

const timelineLayoutOf = (tv: Page, testId = 'tv-timeline') =>
  tv.evaluate((id) => {
    const box = document.querySelector(`[data-testid="${id}"]`);
    const items = [
      ...(box?.querySelectorAll(
        '[data-testid="tv-card"], [data-testid="mystery-card"], [data-testid="steal-position"], [data-testid^="reveal-card"]',
      ) ?? []),
    ];
    const root = document.documentElement;

    return {
      rows: new Set(items.map((item) => Math.round(item.getBoundingClientRect().top))).size,
      timelineScrolls: !!box && box.scrollHeight > box.clientHeight,
      pageScrolls: root.scrollHeight > root.clientHeight,
      inside: items.every((item) => {
        const rect = item.getBoundingClientRect();
        const bounds = box?.getBoundingClientRect();

        return !!bounds && rect.left >= bounds.left && rect.right <= bounds.right && rect.bottom <= bounds.bottom;
      }),
      onScreen: items.every((item) => {
        const rect = item.getBoundingClientRect();

        return rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight;
      }),
    };
  }, testId);

const SIZES = [
  { width: 1920, height: 1080 },
  { width: 1440, height: 810 },
  { width: 1280, height: 720 },
];

const placesOverlap = (tv: Page) =>
  tv.evaluate(() => {
    const boxes = [
      ...document.querySelectorAll(
        '[data-testid="tv-card"], [data-testid="mystery-card"], [data-testid="steal-position"]',
      ),
    ].map((place) => place.getBoundingClientRect());

    return boxes.some((box, i) => i > 0 && boxes[i - 1].top === box.top && boxes[i - 1].right > box.left);
  });

const sizeName = ({ width, height }: { width: number; height: number }) => `${width}x${height}`;

const timelineRowsOf = (tv: Page) =>
  tv.evaluate(() => {
    const timeline = document.querySelector('[data-testid="tv-timeline"]');
    const shownBox = timeline?.querySelector('[data-testid="timeline-window"]') ?? timeline;
    const bounds = shownBox?.getBoundingClientRect();
    const items = [...(timeline?.querySelectorAll('[data-testid="tv-card"], [data-testid="mystery-card"]') ?? [])];
    const boxes = items.map((item) => item.getBoundingClientRect());
    const isShown = (rect: DOMRect) => !!bounds && rect.top >= bounds.top && rect.bottom <= bounds.bottom;
    const firstRowTop = Math.min(...boxes.map(({ top }) => top));
    const { width, height } = boxes[0];
    const root = document.documentElement;

    return {
      card: { width: Math.round(width), height: Math.round(height) },
      perRow: boxes.filter(({ top }) => top === firstRowTop).length,
      shown: items.filter((_, i) => isShown(boxes[i])).map((item) => item.textContent),
      hasBar: !!timeline?.querySelector('[data-testid="timeline-rows-bar"]'),
      pageScrolls: root.scrollHeight > root.clientHeight || root.scrollWidth > root.clientWidth,
      onScreen: boxes
        .filter(isShown)
        .every((rect) => rect.left >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight),
    };
  });

const yearsOf = (from: number, count: number) => Array.from({ length: count }, (_, i) => String(1970 + (from + i) * 3));

const CARD_SIZES = [
  { size: { width: 1440, height: 810 }, card: { width: 140, height: 162 }, perRow: 5 },
  { size: { width: 1920, height: 1080 }, card: { width: 187, height: 216 }, perRow: 5 },
  { size: { width: 1280, height: 720 }, card: { width: 124, height: 144 }, perRow: 5 },
  { size: { width: 2560, height: 1080 }, card: { width: 187, height: 216 }, perRow: 8 },
];

test(
  'with 2, 4 and 8 Cards the Confirmed selection changes neither the size nor the height of the Cards',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    const timeline = tv.getByTestId('tv-timeline');
    const mystery = timeline.getByTestId('mystery-card');
    const firstCardTop = async () =>
      Math.round((await timeline.getByTestId('tv-card').first().boundingBox())?.y ?? Number.NaN);

    for (const { size, card } of CARD_SIZES) {
      const tops = new Set<number>();

      for (const activeCards of [2, 4, 8]) {
        await test.step(`${activeCards} cards at ${sizeName(size)}`, async () => {
          await showTurn(tv, view({ activeCards }), size);
          await expect(timeline.getByTestId('tv-card')).toHaveCount(activeCards);
          await expect(mystery).toHaveCount(0);
          expect((await timelineRowsOf(tv)).card).toEqual(card);
          tops.add(await firstCardTop());

          await showTurn(tv, view({ activeCards, confirmedSelection: 1 }), size);
          await expect(mystery).toBeVisible();
          const cardSizes = (await cardBoxesOf(tv)).map(({ width, height }) => ({ width, height }));
          expect(cardSizes).toEqual(cardSizes.map(() => card));
          const { width, height } = (await mystery.boundingBox())!;
          expect({ width: Math.round(width), height: Math.round(height) }).toEqual(card);
          tops.add(await firstCardTop());
        });
      }

      expect(tops.size, `the Cards stand at one height at ${sizeName(size)}`).toBe(1);
    }
  },
);

test(
  'the years of the Cards stand level for an artist and a title of one, two and more lines',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    const long = 'Bardzo długa nazwa, która nie mieści się w dwóch liniach karty';
    const timeline = [
      { artist: 'Maryla Rodowicz', year: 1974, title: 'Małgośka, szkoda łez' },
      { artist: 'Beyoncé', year: 2008, title: 'Single Ladies (Put a Ring on It)' },
      { artist: 'Artur Rojek', year: 2014, title: 'Beksa' },
      { artist: long, year: 2020, title: long },
    ];
    const turn = view({});
    const longAndShort = {
      ...turn,
      players: turn.players.map((player) => (player.name === 'Kasia' ? { ...player, timeline } : player)),
    };

    for (const { size } of CARD_SIZES) {
      await test.step(sizeName(size), async () => {
        await showTurn(tv, longAndShort, size);
        await expect(tv.getByTestId('tv-timeline').getByTestId('tv-card')).toHaveCount(4);
        const texts = await tv.getByTestId('tv-card').evaluateAll((all) =>
          all.map((card) => {
            const [artist, year, title] = Array.from(card.children, (text) => text.getBoundingClientRect());
            const { top, bottom } = card.getBoundingClientRect();

            return {
              yearTop: Math.round(year.top),
              isInCard: artist.top >= top && title.bottom <= bottom,
              overlaps: artist.bottom > year.top || year.bottom > title.top,
            };
          }),
        );

        expect(texts).toEqual(texts.map(() => ({ yearTop: texts[0].yearTop, isInCard: true, overlaps: false })));
      });
    }
  },
);

test(
  'the "?" card has the avatar and the name of the active player on its top edge',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();

    for (const { name, turn } of [
      { name: 'Kasia', turn: { selection: 0 } },
      { name: 'Aleksandra', turn: { selection: 0 } },
      { name: 'Kasia', turn: { confirmedSelection: 0 } },
      { name: 'Wmmmmmmmmm', turn: { confirmedSelection: 0 } },
    ]) {
      await test.step(`${name}, ${Object.keys(turn)[0]}`, async () => {
        await showTurn(tv, withActiveName(view(turn), name, true));
        const card = tv.getByTestId('mystery-card');
        await expect(card).toContainText('gra teraz');
        const chip = card.getByTestId('mystery-player');
        await expect(chip).toHaveText(name);
        const [cardBox, chipBox, avatarBox] = [
          (await card.boundingBox())!,
          (await chip.boundingBox())!,
          (await chip.locator('img').boundingBox())!,
        ];
        expect({ width: avatarBox.width, height: avatarBox.height }).toEqual({ width: 24, height: 24 });
        expect(chipBox.y < cardBox.y && chipBox.y + chipBox.height > cardBox.y).toBe(true);
        expect(await isWholeInTimelineWindow(tv, 'mystery-player')).toBe(true);
        await tv.screenshot({ path: test.info().outputPath(`chip-${name}-${Object.keys(turn)[0]}.png`) });
        const isNameWhole = await chip
          .getByText(name, { exact: true })
          .evaluate((element) => element.scrollWidth <= element.clientWidth);
        expect(isNameWhole, 'the name is in full').toBe(true);
      });
    }
  },
);

test('on a 4:3 screen 5 Cards in a row are whole', { tag: '@desktop-only' }, async ({ party }) => {
  const tv = await party.openTv();
  await showTurn(tv, view({ activeCards: 19 }), { width: 1024, height: 768 });
  await expect(tv.getByTestId('timeline-rows-bar')).toBeVisible();
  const { perRow } = await timelineRowsOf(tv);
  const shown = (await tv.getByTestId('timeline-window').boundingBox())!;
  const row = (await cardBoxesOf(tv)).slice(0, perRow);
  expect({
    perRow,
    isWhole: row.every(({ x, width }) => x >= shown.x && x + width <= shown.x + shown.width),
  }).toEqual({ perRow: 5, isWhole: true });
});

test(
  'a long timeline keeps one card size and shows two rows at every screen size',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();

    for (const { size, card, perRow } of CARD_SIZES) {
      await test.step(`rows of ${perRow} at ${sizeName(size)}`, async () => {
        await showTurn(tv, view({ activeCards: 19, clock: clockOf('selection', 41_000, 60_000) }), size);
        await expect(tv.getByTestId('tv-timeline').getByTestId('tv-card')).toHaveCount(19);
        await tv.screenshot({ path: test.info().outputPath(`long-timeline-${sizeName(size)}.png`) });
        const rows = await timelineRowsOf(tv);
        expect(rows).toEqual({
          card,
          perRow,
          shown: cards(2 * perRow).map(({ artist, year, title }) => `${artist}${year}${title}`),
          hasBar: true,
          pageScrolls: false,
          onScreen: true,
        });
      });
    }
  },
);

test(
  'a long timeline fits above the host panel of a Steal window at every screen size',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();

    for (const size of SIZES) {
      await test.step(sizeName(size), async () => {
        await showTurn(tv, view({ activeCards: 19, activePhone: false, steal: STEAL_WINDOW }), size);
        await expect(tv.getByTestId('host-play')).toHaveAttribute('data-step', 'steal');
        await tv.screenshot({ path: test.info().outputPath(`long-steal-${sizeName(size)}.png`) });
        const { shown, pageScrolls, onScreen } = await timelineRowsOf(tv);
        expect({ shown: shown.length, pageScrolls, onScreen }).toEqual({
          shown: 10,
          pageScrolls: false,
          onScreen: true,
        });
        const panel = await tv.getByTestId('host-play').boundingBox();
        expect(panel && panel.y + panel.height <= size.height, 'the panel is on screen').toBe(true);
        const lastShownCard = (await cardBoxesOf(tv))[8];
        expect(lastShownCard.y + lastShownCard.height, 'the cards end above the panel').toBeLessThanOrEqual(panel!.y);
      });
    }
  },
);

test(
  'after a Selection and a Confirmed selection the timeline scrolls so that the row of the "?" card is on top, in 0.7 s or at once with reduced motion',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    const timeline = tv.getByTestId('tv-timeline');
    const shownYears = async () =>
      (await timelineRowsOf(tv)).shown.map((text) => (text?.includes('?') ? '?' : text?.match(/\d{4}/)?.[0]));
    await showTurn(tv, view({ activeCards: 19, clock: clockOf('selection', 41_000, 60_000) }));
    await expect(timeline.getByRole('img')).toHaveAccessibleName('Widać rzędy 1-2 z 4');
    expect(await shownYears()).toEqual(yearsOf(0, 10));

    for (const turn of [
      { selection: 7, clock: clockOf('selection', 41_000, 60_000) },
      { confirmedSelection: 7, clock: clockOf('ask', 8_000, 10_000) },
    ]) {
      await showTurn(tv, view({ activeCards: 19, ...turn }));
      await expect(timeline.getByRole('img')).toHaveAccessibleName('Widać rzędy 2-3 z 4');
      expect(await shownYears()).toEqual([...yearsOf(5, 2), '?', ...yearsOf(7, 7)]);
    }

    await showTurn(tv, view({ activeCards: 19, confirmedSelection: 19, clock: clockOf('ask', 8_000, 10_000) }));
    await expect(timeline.getByRole('img')).toHaveAccessibleName('Widać rzędy 3-4 z 4');
    expect(await shownYears()).toEqual([...yearsOf(10, 9), '?']);

    const grid = tv.getByTestId('timeline-window').locator('> div > div');
    expect(await grid.evaluate((element) => getComputedStyle(element).transitionDuration)).toBe('0s');
    await tv.emulateMedia({ reducedMotion: 'no-preference' });
    expect(await grid.evaluate((element) => getComputedStyle(element).transitionDuration)).toBe('0.7s');
  },
);

type LiveTv = { showView: (tvView: PlayingTvView) => void; slides: string[] };

const fakeStreamAndRecordSlides = (): void => {
  const live = window as unknown as LiveTv;
  const { animate } = Element.prototype;
  live.slides = [];

  Element.prototype.animate = function (this: HTMLElement, ...args: Parameters<Element['animate']>) {
    if (this.dataset.flip) {
      live.slides.push(this.dataset.flip);
    }

    return animate.apply(this, args);
  };

  window.EventSource = class extends EventTarget {
    static readonly CLOSED = 2;
    constructor() {
      super();
      live.showView = (tvView) =>
        this.dispatchEvent(new MessageEvent('view', { data: JSON.stringify(tvView) })) as unknown as void;
    }
    close(): void {}
  } as unknown as typeof EventSource;
};

test(
  'a new view during or after the scroll of a long timeline slides no Card, and the next tap slides only what it moves',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    await tv.emulateMedia({ reducedMotion: 'no-preference' });
    await tv.addInitScript(fakeStreamAndRecordSlides);
    await tv.reload();
    const slidesOf = (tvView: PlayingTvView) =>
      tv.evaluate(async (shownView) => {
        const live = window as unknown as LiveTv;
        live.slides = [];
        live.showView(shownView);
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));

        return live.slides;
      }, tvView);
    const slidesAfter = (selection: number | null, tokens = 0) =>
      slidesOf(withTokens(view({ activeCards: 19, selection }), tokens));

    const slidesAfterThief = (selection: number, tokens = 0) => {
      const thief = { playerId: 'tomek', selecting: true, selection };
      const steal = { ...STEAL_WINDOW, frozen: true, thief };

      return slidesOf(withTokens(view({ activeCards: 19, steal }), tokens));
    };

    const runningPulses = () =>
      tv
        .getByTestId('steal-position')
        .locator('> div')
        .evaluate((place) => place.getAnimations().filter(({ playState }) => playState === 'running').length);
    const cardKeys = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `card-${from + i}`);
    const grid = tv.getByTestId('timeline-window').locator('> div > div');
    const inScroll = (change: 'stop in the middle' | 'finish') =>
      grid.evaluate((element, what) => {
        const [scroll] = element.getAnimations();
        const { duration } = scroll.effect!.getComputedTiming();

        if (what === 'finish') {
          scroll.finish();
        } else {
          scroll.pause();
          scroll.currentTime = Number(duration) / 2;
        }
      }, change);

    expect(await slidesAfter(null)).toEqual([]);
    expect(await slidesAfter(12)).toEqual(cardKeys(12, 18));
    await inScroll('stop in the middle');
    expect(await slidesAfter(12, 1), 'in the middle of the scroll').toEqual([]);
    await inScroll('finish');
    expect(await slidesAfter(12, 2), 'after the scroll').toEqual([]);
    expect(await slidesAfter(13)).toEqual(['card-12', 'mystery']);

    await slidesAfterThief(12);
    const movedByThief = await slidesAfterThief(3);
    expect(movedByThief, 'a tap of the thief in another row').toContain('thief');
    const rowBetween = cardKeys(4, 8);
    expect(movedByThief.filter((key) => rowBetween.includes(key))).toEqual([]);
    await inScroll('stop in the middle');
    expect(await slidesAfterThief(3, 1), 'in the middle of the scroll to the thief').toEqual([]);
    expect(await runningPulses(), 'a new view keeps the pulse').toBe(1);
  },
);

const FITS = {
  timelineScrolls: false,
  pageScrolls: false,
  inside: true,
  onScreen: true,
};

type Box = { left: number; top: number; right: number; bottom: number };

const hostTimelineOf = (tv: Page) =>
  tv.evaluate(() => {
    const boxOf = (element: Element): Box => {
      const { left, top, right, bottom } = element.getBoundingClientRect();

      return {
        left: Math.round(left),
        top: Math.round(top),
        right: Math.round(right),
        bottom: Math.round(bottom),
      };
    };

    const timeline = document.querySelector('[data-testid="tv-timeline"]')!;
    const window = boxOf(timeline);
    const cards = [...timeline.querySelectorAll('[data-testid="tv-card"]')].map(boxOf);
    const positions = [...timeline.querySelectorAll('[data-testid^="host-position-"]')].map(boxOf);
    const sizesOf = (selector: string) => [
      ...new Set(
        [...timeline.querySelectorAll(selector)].map((item) => {
          const { width, height } = item.getBoundingClientRect();

          return `${Math.round(width)}x${Math.round(height)}`;
        }),
      ),
    ];
    const isWhole = ({ left, top, right, bottom }: Box) =>
      left >= window.left && right <= window.right && top >= window.top && bottom <= window.bottom;
    const isHidden = ({ top, bottom }: Box) => bottom <= window.top || top >= window.bottom;
    const rowTops = [...new Set(cards.map(({ top }) => top))];
    const root = document.documentElement;

    return {
      cardSizes: sizesOf('[data-testid="tv-card"]'),
      positionSizes: sizesOf('[data-testid^="host-position-"]'),
      rows: rowTops.map((rowTop) => cards.filter(({ top }) => top === rowTop).length),
      wholeRows: rowTops.filter((rowTop) => cards.filter(({ top }) => top === rowTop).every(isWhole)).length,
      cut: [...cards, ...positions].filter((item) => !isWhole(item) && !isHidden(item)).length,
      lastPositionIsNextToLastCard:
        positions.at(-1)!.top === cards.at(-1)!.top && positions.at(-1)!.left > cards.at(-1)!.right,
      isAbovePanel: window.bottom <= boxOf(document.querySelector('[data-testid="host-play"]')!).top,
      panelIsOnScreen: boxOf(document.querySelector('[data-testid="host-play"]')!).bottom <= innerHeight,
      pageScrolls: root.scrollHeight > root.clientHeight || root.scrollWidth > root.clientWidth,
    };
  });

const HOST_TIMELINE = {
  cut: 0,
  lastPositionIsNextToLastCard: true,
  isAbovePanel: true,
  panelIsOnScreen: true,
  pageScrolls: false,
};

for (const { size, activeCards, card, rows } of [
  {
    size: { width: 1920, height: 1080 },
    activeCards: 6,
    card: '187x216',
    rows: [5, 1],
  },
  {
    size: { width: 1920, height: 1080 },
    activeCards: 5,
    card: '187x216',
    rows: [5],
  },
  {
    size: { width: 1440, height: 810 },
    activeCards: 7,
    card: '140x162',
    rows: [4, 3],
  },
  {
    size: { width: 1440, height: 810 },
    activeCards: 14,
    card: '140x162',
    rows: [4, 4, 4, 2],
  },
  {
    size: { width: 1280, height: 720 },
    activeCards: 14,
    card: '124x144',
    rows: [4, 4, 4, 2],
  },
]) {
  test(
    `${activeCards} Cards of a Phoneless player stand in rows of ${rows[0]} at ${sizeName(size)}, each row whole`,
    { tag: '@desktop-only' },
    async ({ party }) => {
      const tv = await party.openTv();
      await showTurn(tv, view({ activeCards, activePhone: false }), size);
      const timeline = tv.getByTestId('tv-timeline');
      await expect(timeline.getByTestId('tv-card')).toHaveCount(activeCards);
      await tv.screenshot({ path: test.info().outputPath('start.png') });
      const expected = {
        ...HOST_TIMELINE,
        cardSizes: [card],
        positionSizes: [`44x${card.split('x')[1]}`],
        rows,
        wholeRows: Math.min(rows.length, 2),
      };
      expect(await hostTimelineOf(tv)).toEqual(expected);

      const lastPosition = tv.getByTestId(`host-position-${activeCards}`);
      await tv.emulateMedia({ reducedMotion: 'no-preference' });
      await timeline.hover();
      await tv.mouse.wheel(0, 5_000);
      await expect(lastPosition).toBeInViewport({ ratio: 1 });
      await lastPosition.click();
      await expect(lastPosition).toHaveAttribute('aria-pressed', 'true');
      const movingCards = await timeline
        .locator('[data-flip]')
        .evaluateAll((items) => items.filter((item) => item.getAnimations().length > 0).length);
      expect(movingCards, 'a click after a scroll does not move the Cards').toBe(0);
      await expect(tv.getByTestId('host-place-confirm')).toBeEnabled();
      await tv.screenshot({ path: test.info().outputPath('end.png') });
      expect(await hostTimelineOf(tv)).toEqual(expected);

      await showTurn(tv, { ...view({ activeCards, activePhone: false }), problem: 'speaker-offline' }, size);
      await expect(tv.getByTestId('retry-music')).toBeVisible();
      expect(await hostTimelineOf(tv), 'with a music problem over it').toMatchObject(HOST_TIMELINE);
    },
  );
}

test(
  'the Cards of a Phoneless player keep their size and height from the Selection to the Reveal, and the chosen Position is in view',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    const thief = {
      ...STEAL_WINDOW,
      thief: { playerId: 'tomek', selecting: true, selection: null },
    };

    for (const size of SIZES) {
      for (const activeCards of [3, 14]) {
        await test.step(`${activeCards} cards at ${sizeName(size)}`, async () => {
          const position = activeCards - 1;
          const shown = {
            activeCards,
            activePhone: false,
            confirmedSelection: position,
          };
          const phonelessThief = view({ ...shown, position, steal: thief });
          const boxes = [];

          for (const { step, tvView, chosen } of [
            {
              step: 'answer',
              tvView: view(shown),
              chosen: `host-position-${position}`,
            },
            {
              step: 'thief',
              tvView: {
                ...phonelessThief,
                players: phonelessThief.players.map((player) =>
                  player.id === 'tomek' ? { ...player, phone: false } : player,
                ),
              },
              chosen: 'mystery-card',
            },
            {
              step: 'steal',
              tvView: view({ ...shown, position, steal: STEAL_WINDOW }),
              chosen: 'mystery-card',
            },
          ]) {
            await showTurn(tv, tvView, size);
            await expect(tv.getByTestId(chosen)).toBeInViewport({ ratio: 1 });
            await tv.screenshot({
              path: test.info().outputPath(`${step}-${activeCards}-${sizeName(size)}.png`),
            });

            if (step !== 'steal') {
              expect(await hostTimelineOf(tv), step).toMatchObject({
                ...HOST_TIMELINE,
                lastPositionIsNextToLastCard: true,
              });
            }

            const panelTop = (await tv.getByTestId('host-play').boundingBox())!.y;
            const chosenBox = (await tv.getByTestId(chosen).boundingBox())!;
            expect(chosenBox.y + chosenBox.height, step).toBeLessThanOrEqual(panelTop);
            boxes.push(...(await cardBoxesOf(tv)));
          }

          await showTurn(
            tv,
            withActiveName(
              revealOf({
                outcome: 'right',
                activeCards,
                position,
              }),
              'Kasia',
              false,
            ),
            size,
          );
          await tv.screenshot({
            path: test.info().outputPath(`reveal-${activeCards}-${sizeName(size)}.png`),
          });
          boxes.push(...(await cardBoxesOf(tv)));
          expect(new Set(boxes.map(({ width, height }) => `${width}x${height}`)).size).toBe(1);

          if (activeCards === 3) {
            expect(new Set(boxes.map(({ y }) => y)).size, 'one height').toBe(1);
          }
        });
      }
    }
  },
);

const stealBy = (
  name: string,
  turn: { activeCards: number; mystery: number; thiefAt: number; confirmed?: boolean },
) => {
  const { activeCards, mystery, thiefAt, confirmed = false } = turn;
  const tvView = view({
    activeCards,
    steal: {
      ...STEAL_WINDOW,
      confirmedSelections: confirmed ? [{ playerId: 'tomek', position: thiefAt }] : [],
      thief: { playerId: 'tomek', selecting: !confirmed, selection: confirmed ? null : thiefAt },
    },
    position: mystery,
    thiefClock: confirmed ? null : clockOf('thiefSelection', 8_000, 10_000),
  });

  return {
    ...tvView,
    players: tvView.players.map((player) => (player.id === 'tomek' ? { ...player, name } : player)),
  };
};

test(
  "the Thief's place is narrow, is whole beside a full row and moves no Card to another row at every screen size",
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    const place = tv.getByTestId('steal-position');

    for (const size of [...SIZES, { width: 1024, height: 768 }]) {
      for (const { activeCards, thiefAt } of [
        { activeCards: 4, thiefAt: 0 },
        { activeCards: 4, thiefAt: 4 },
        { activeCards: 8, thiefAt: 3 },
      ]) {
        await test.step(`${activeCards} cards, position ${thiefAt} at ${sizeName(size)}`, async () => {
          const turn = { activeCards, mystery: 1, thiefAt };
          const without = view({ activeCards, confirmedSelection: 1 });
          await showTurn(tv, without, size);
          const rowsWithout = (await cardBoxesOf(tv)).map(({ y }) => y);

          await showTurn(tv, stealBy('Tomek', turn), size);
          await expect(place).toHaveAttribute('data-state', 'selection');
          await tv.screenshot({
            path: test.info().outputPath(`thief-${activeCards}-${thiefAt}-${sizeName(size)}.png`),
          });
          expect((await cardBoxesOf(tv)).map(({ y }) => y)).toEqual(rowsWithout);
          expect(await isWholeInTimelineWindow(tv, 'steal-position')).toBe(true);
          expect((await timelineLayoutOf(tv)).onScreen).toBe(true);
          expect(await placesOverlap(tv)).toBe(false);

          if (size.width === 1440) {
            const { width, height } = (await place.boundingBox())!;
            expect({ width: Math.round(width), height: Math.round(height) }).toEqual({ width: 76, height: 162 });
          }
        });
      }
    }
  },
);

test(
  'the chip on the "?" card stays clear of the row above it at every screen size',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    const steal = stealBy('Tomek', { activeCards: 9, mystery: 6, thiefAt: 2 });
    const phonelessIds = ['kasia', 'tomek'];
    const phonelessSteal = {
      ...steal,
      players: steal.players.map((player) => (phonelessIds.includes(player.id) ? { ...player, phone: false } : player)),
    };

    for (const size of SIZES) {
      for (const [timeline, tvView] of Object.entries({ shown: steal, 'clicked by the host': phonelessSteal })) {
        await test.step(`the Timeline ${timeline} at ${sizeName(size)}`, async () => {
          await showTurn(tv, tvView, size);
          const chip = (await tv.getByTestId('mystery-player').boundingBox())!;
          const card = (await tv.getByTestId('mystery-card').boundingBox())!;
          const rowsAbove = (await cardBoxesOf(tv)).filter(({ y }) => y < card.y - 1);
          const bottomAbove = Math.max(...rowsAbove.map(({ y, height }) => y + height));
          expect(rowsAbove.length).toBeGreaterThan(0);
          expect(chip.y - bottomAbove).toBeGreaterThanOrEqual(8);
        });
      }
    }
  },
);

test(
  "the Thief's place pulses until the confirmation, not with reduced motion, and keeps a wide name inside",
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    const face = tv.getByTestId('steal-position').locator('> div');
    const turn = { activeCards: 3, mystery: 1, thiefAt: 3 };

    await showTurn(tv, stealBy('Tomek', turn));
    await expect(face).toHaveCSS('border-style', 'dashed');
    await expect(face).toHaveCSS('animation-name', 'none');
    await tv.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(face).not.toHaveCSS('animation-name', 'none');
    await showTurn(tv, stealBy('Tomek', { ...turn, confirmed: true }));
    await expect(face).toHaveCSS('border-style', 'solid');
    await expect(face).toHaveCSS('animation-name', 'none');

    for (const name of ['Aleksandra', 'Wmmmmmmmmm']) {
      await showTurn(tv, stealBy(name, { ...turn, confirmed: true }));
      await tv.screenshot({ path: test.info().outputPath(`thief-${name}.png`) });
      expect(await face.evaluate(({ scrollWidth, clientWidth }) => scrollWidth <= clientWidth), name).toBe(true);
      const call = tv.getByTestId('steal-countdown').getByText(`${name} kradnie`);
      expect((await call.boundingBox())!.width, 'the call leaves room for the active player').toBeLessThanOrEqual(240);
    }
  },
);

test(
  'a long Timeline scrolls to the row that the thief taps, also far from the "?" card and in the turn of a Phoneless player',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();

    for (const phone of [true, false]) {
      for (const thiefAt of [0, 7, 12, 19]) {
        const tvView = stealBy('Tomek', { activeCards: 19, mystery: 8, thiefAt });
        await showTurn(tv, withActiveName(tvView, 'Kasia', phone));
        await tv.screenshot({
          path: test.info().outputPath(`thief-long-${thiefAt}-${phone ? 'phone' : 'phoneless'}.png`),
        });
        expect(await isWholeInTimelineWindow(tv, 'steal-position'), `position ${thiefAt}`).toBe(true);
      }
    }
  },
);

test(
  'the name of a Phoneless player is whole on the chosen Position at both ends of a row',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();

    for (const size of SIZES) {
      for (const confirmedSelection of [0, 4]) {
        await test.step(`Position ${confirmedSelection} at ${sizeName(size)}`, async () => {
          const tvView = view({
            activeCards: 4,
            activePhone: false,
            confirmedSelection,
          });
          await showTurn(tv, withActiveName(tvView, 'Wmmmmmmmmm', false), size);
          const position = tv.getByTestId(`host-position-${confirmedSelection}`);
          await expect(position).toHaveText('Wmmmmmmmmm');
          await tv.screenshot({
            path: test.info().outputPath(`name-${confirmedSelection}-${sizeName(size)}.png`),
          });
          const name = (await position.getByText('Wmmmmmmmmm').boundingBox())!;
          const box = (await tv.getByTestId('tv-timeline').boundingBox())!;
          expect(name.x).toBeGreaterThanOrEqual(box.x);
          expect(name.y).toBeGreaterThanOrEqual(box.y);
          expect(name.x + name.width).toBeLessThanOrEqual(box.x + box.width);
        });
      }
    }
  },
);

const REVEAL_POSITION = 3;

const wordsOf = (length: number): string => 'Bohemian Rhapsody Live At Wembley Stadium '.repeat(3).slice(0, length);

const ANSWER_OF_60_CHARACTERS = { title: wordsOf(30), artist: wordsOf(30) };

const LONGEST_ANSWER = { title: wordsOf(ANSWER_MAX_LENGTH), artist: wordsOf(ANSWER_MAX_LENGTH) };

type RevealLayout = 'reveal' | 'tightReveal';

const revealView = ({
  activeCards,
  layout,
  answer,
  isRight = false,
}: {
  activeCards: number;
  layout: RevealLayout;
  answer: { title: string; artist: string };
  isRight?: boolean;
}): PlayingTvView => {
  const tvView = view({ activeCards, activePhone: false });

  return {
    ...tvView,
    table: {
      ...tvView.table,
      turn: makeRevealedTurn({
        playerId: 'kasia',
        position: REVEAL_POSITION,
        reveal: makeReveal({
          card: {
            title: "(I Can't Get No) Satisfaction - Mono Version",
            artist: 'Earth, Wind & Fire feat. The Emotions',
            year: 1960,
          },
          outcome: 'wrong',
          answer: { ...answer, mode: 'type', verdict: isRight ? 'given' : 'pending', tokenGranted: isRight },
          steals: layout === 'tightReveal' ? [{ playerId: 'tomek', position: 1 }] : [],
        }),
      }),
    },
  };
};

const LAPTOP_HEIGHT = 810;

const ONE_ROW_OF_SMALL_CARDS_AT_720 = 7;

type RevealCase = {
  label: string;
  activeCards: number;
  layout: RevealLayout;
  answer: typeof LONGEST_ANSWER;
};

test(
  'a reveal with the falling card, an open verdict and a steal result fits at every screen size',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();

    for (const size of SIZES) {
      const cases: RevealCase[] = [
        { label: 'an open verdict', activeCards: 14, layout: 'reveal', answer: ANSWER_OF_60_CHARACTERS },
        size.height < LAPTOP_HEIGHT
          ? {
              label: 'a steal result and an open verdict',
              activeCards: ONE_ROW_OF_SMALL_CARDS_AT_720,
              layout: 'tightReveal',
              answer: ANSWER_OF_60_CHARACTERS,
            }
          : {
              label: 'a steal result and the longest answer',
              activeCards: 14,
              layout: 'tightReveal',
              answer: LONGEST_ANSWER,
            },
      ];

      const casesWithVerdict = cases.flatMap((revealCase) => [
        { ...revealCase, isRight: false },
        { ...revealCase, label: `${revealCase.label}, then right`, isRight: true },
      ]);

      for (const { label, activeCards, layout, answer, isRight } of casesWithVerdict) {
        await test.step(`${activeCards} cards, ${label} at ${sizeName(size)}`, async () => {
          await showTurn(tv, revealView({ activeCards, layout, answer, isRight }), size);
          await tv.screenshot({ path: test.info().outputPath(`${sizeName(size)}-${layout}-${isRight}.png`) });
          const timeline = tv.getByTestId('reveal-timeline');
          await expect(timeline.getByTestId('reveal-card-falling')).toBeVisible();
          await expect(tv.getByTestId('steal-position')).toHaveCount(layout === 'tightReveal' ? 1 : 0);
          expect(await isWholeInTimelineWindow(tv, 'reveal-card-falling'), 'the falling card is whole').toBe(true);
          await expect(tv.getByTestId('reveal-answer')).toBeInViewport({ ratio: 1 });
          expect(await tv.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(true);
        });
      }
    }
  },
);

for (const size of SIZES.filter(({ height }) => height <= LAPTOP_HEIGHT)) {
  test(
    `a music problem, an open verdict and a steal result fit in the Reveal at ${sizeName(size)}`,
    { tag: '@desktop-only' },
    async ({ party }) => {
      const tv = await party.openTv();

      for (const activeCards of [3, 14]) {
        await test.step(`${activeCards} cards`, async () => {
          const tvView = revealView({ activeCards, layout: 'tightReveal', answer: ANSWER_OF_60_CHARACTERS });
          await showTurn(tv, { ...tvView, problem: 'speaker-offline' }, size);
          await expect(tv.getByTestId('retry-music')).toBeVisible();
          await tv.screenshot({ path: test.info().outputPath(`banner-${activeCards}-${sizeName(size)}.png`) });
          const { timelineBox, pageScrolls } = await turnPartsOf(tv);
          expect({ pageScrolls, isCut: timelineBox.isCut }).toEqual({ pageScrolls: false, isCut: false });

          const { y, height } = (await tv.getByTestId('reveal-answer').boundingBox())!;
          expect(y + height).toBeLessThanOrEqual(timelineBox.bottom);
        });
      }
    },
  );
}

test('a reveal shows the whole longest answer at every screen size', { tag: '@desktop-only' }, async ({ party }) => {
  const tv = await party.openTv();

  for (const size of SIZES) {
    await test.step(sizeName(size), async () => {
      await showTurn(tv, revealView({ activeCards: 3, layout: 'tightReveal', answer: LONGEST_ANSWER }), size);
      const answer = tv.getByTestId('reveal-answer-text');
      await expect(answer).toHaveText(`„${LONGEST_ANSWER.title}” · „${LONGEST_ANSWER.artist}”`);
      await expect(answer).toBeInViewport({ ratio: 1 });
      expect(await answer.evaluate((text) => text.scrollHeight <= text.clientHeight)).toBe(true);
    });
  }
});

const TURN_STEPS = [
  {
    step: 'Selection',
    countdown: 'selection-countdown',
    tvView: view({ clock: clockOf('selection', 41_000, 60_000) }),
  },
  {
    step: 'Ask step',
    countdown: 'ask-countdown',
    tvView: view({ confirmedSelection: 1, ask: 'open', clock: clockOf('ask', 8_000, 10_000) }),
  },
  {
    step: 'Answer step',
    countdown: 'answer-step-countdown',
    tvView: view({ confirmedSelection: 1, ask: 'yes', clock: clockOf('answerStep', 12_000, 20_000) }),
  },
  { step: 'Steal window', countdown: 'steal-countdown', tvView: view({ steal: { ...STEAL_WINDOW, thief: null } }) },
  {
    step: 'Pause',
    countdown: 'selection-countdown',
    tvView: view({ paused: true, clock: { ...clockOf('selection', 41_000, 60_000), frozen: true } }),
  },
] as const;

const turnPartsOf = (tv: Page) =>
  tv.evaluate(() => {
    const boxOf = (testId: string) => {
      const element = document.querySelector(`[data-testid="${testId}"]`);
      const rect = element?.getBoundingClientRect();

      return {
        left: Math.round(rect?.left ?? -1),
        top: Math.round(rect?.top ?? -1),
        right: Math.round(rect?.right ?? -1),
        bottom: Math.round(rect?.bottom ?? -1),
        isCut: !element || element.scrollWidth > element.clientWidth || element.scrollHeight > element.clientHeight,
      };
    };

    const root = document.documentElement;

    return {
      tab: boxOf('player-tab'),
      song: boxOf('turn-song'),
      timelineBox: boxOf('timeline-box'),
      pageScrolls: root.scrollHeight > root.clientHeight || root.scrollWidth > root.clientWidth,
      viewport: { width: innerWidth, height: innerHeight },
    };
  });

test(
  'every step of the Turn keeps the player on the left and the song on the right, with nothing cut, at 1920x1080 and 1440x810',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();

    for (const size of [
      { width: 1920, height: 1080 },
      { width: 1440, height: 810 },
    ]) {
      await test.step(sizeName(size), async () => {
        const tabSizes: { step: string; width: number; height: number }[] = [];

        for (const { step, countdown, tvView } of TURN_STEPS) {
          await showTurn(tv, tvView, size);
          await expect(tv.getByTestId('player-tab').getByTestId('active-player'), step).toHaveText('Kasia');
          await expect(tv.getByTestId('turn-song').getByTestId(countdown), step).toBeVisible();
          await expect(tv.getByTestId('tv-game'), step).not.toContainText('Oś czasu');
          await expect(tv.getByTestId('tv-game'), step).not.toContainText('starsze');
          const { tab, song, timelineBox, pageScrolls, viewport } = await turnPartsOf(tv);
          await tv.screenshot({ path: test.info().outputPath(`${step}-${sizeName(size)}.png`) });

          expect({ step, pageScrolls, tabIsCut: tab.isCut, songIsCut: song.isCut }).toEqual({
            step,
            pageScrolls: false,
            tabIsCut: false,
            songIsCut: false,
          });
          expect(timelineBox.bottom <= viewport.height && timelineBox.right <= viewport.width, step).toBe(true);
          expect({
            step,
            tabJoinsTimeline: tab.left === timelineBox.left && tab.bottom === timelineBox.top + 1,
          }).toEqual({
            step,
            tabJoinsTimeline: true,
          });
          expect(
            song.left >= tab.right && song.bottom <= timelineBox.top && song.right <= timelineBox.right,
            step,
          ).toBe(true);
          tabSizes.push({ step, width: tab.right - tab.left, height: tab.bottom - tab.top });
        }

        const [first] = tabSizes;
        expect(tabSizes).toEqual(tabSizes.map(({ step }) => ({ ...first, step })));
      });
    }
  },
);

const REVEALED_CARD: PublicCard = {
  title: 'Nie pytaj o Polskę',
  artist: 'Obywatel G.C.',
  year: 1988,
};

const TYPED_ANSWER = {
  title: 'Nie pytaj o Polskę',
  artist: 'Obywatel GC',
  mode: 'type',
} as const;

const revealOf = (
  {
    activeCards = 3,
    position = REVEAL_POSITION,
    ...changes
  }: Partial<AnsweredRevealView> & { activeCards?: number; position?: number },
  reveal: RevealView = makeReveal({
    card: REVEALED_CARD,
    steals: changes.stolenBy ? [{ playerId: changes.stolenBy, position: position - 1 }] : [],
    ...changes,
  }),
): PlayingTvView => {
  const { outcome, stolenBy } = reveal;
  const tvView = view({ activeCards });
  const ownerTimelineAfterReveal = [
    ...cards(activeCards).slice(0, position),
    REVEALED_CARD,
    ...cards(activeCards).slice(position),
  ];
  const playersOfReveal = tvView.players.map((player) => {
    const isOwner = (outcome === 'right' && player.id === 'kasia') || player.id === stolenBy;

    return isOwner ? { ...player, timeline: ownerTimelineAfterReveal } : player;
  });

  return {
    ...tvView,
    players: playersOfReveal,
    table: {
      ...tvView.table,
      turn: makeRevealedTurn({ playerId: 'kasia', position, reveal }),
    },
  };
};

const REVEAL_KINDS = [
  {
    kind: 'a placed card with a Token',
    tvView: revealOf({
      outcome: 'right',
      answer: { ...TYPED_ANSWER, verdict: 'given', tokenGranted: true },
    }),
    outcomeText: 'dobre miejsce',
    mark: 'reveal-card-landed',
    result: 'known-answer-sign',
  },
  {
    kind: 'a placed card without a Token',
    tvView: revealOf({
      outcome: 'right',
      answer: { ...TYPED_ANSWER, verdict: 'none', tokenGranted: false },
    }),
    outcomeText: 'dobre miejsce',
    mark: 'reveal-card-landed',
    result: 'reveal-answer',
  },
  {
    kind: 'a Dropped card',
    tvView: revealOf({
      outcome: 'wrong',
      answer: { ...TYPED_ANSWER, verdict: 'pending', tokenGranted: false },
    }),
    outcomeText: 'złe miejsce',
    mark: 'reveal-card-falling',
    result: 'verdict-give',
  },
  {
    kind: 'a Stolen card',
    tvView: revealOf({ outcome: 'wrong', stolenBy: 'tomek' }),
    outcomeText: 'złe miejsce',
    mark: 'reveal-card-flying',
    result: 'steal-position',
  },
  {
    kind: 'a Dropped card after the time is up',
    tvView: revealOf({}, makeUnansweredReveal({ card: REVEALED_CARD })),
    outcomeText: 'czas minął',
    mark: 'tv-card',
    result: 'reveal-outcome',
  },
] as const;

const placeOf = ({ left, top, right, bottom }: { left: number; top: number; right: number; bottom: number }) => ({
  left,
  top,
  right,
  bottom,
});

const tabContentOf = (tv: Page) =>
  tv.getByTestId('player-tab').evaluate((tab) => {
    const partOf = (element: Element | null | undefined) => {
      if (!element) {
        return null;
      }

      const { left, top, right, bottom } = element.getBoundingClientRect();

      return { left, top, right, bottom, fontSize: getComputedStyle(element).fontSize };
    };

    return {
      tab: partOf(tab),
      avatar: partOf(tab.querySelector('img')),
      name: partOf(tab.querySelector('[data-testid="active-player"]')),
      outcome: partOf(tab.querySelector('[data-testid="reveal-outcome"]')),
    };
  });

for (const size of SIZES) {
  test(
    `every Reveal keeps the player tab and the song in the boxes of the Turn at ${sizeName(size)}`,
    { tag: '@desktop-only' },
    async ({ party }) => {
      const tv = await party.openTv();
      await showTurn(tv, view({ clock: clockOf('selection', 41_000, 60_000) }), size);
      const turnParts = await turnPartsOf(tv);

      for (const { kind, tvView, outcomeText, mark, result } of REVEAL_KINDS) {
        await showTurn(tv, tvView, size);
        const tab = tv.getByTestId('player-tab');
        const song = tv.getByTestId('turn-song');
        await expect(tab.getByTestId('active-player'), kind).toHaveText('Kasia');
        await expect(tab.getByTestId('reveal-outcome'), kind).toHaveText(outcomeText);
        await expect(song.getByTestId('reveal-title'), kind).toHaveText(REVEALED_CARD.title);
        await expect(song.getByTestId('reveal-artist'), kind).toHaveText(REVEALED_CARD.artist);
        await expect(song.getByTestId('reveal-year'), kind).toHaveText(String(REVEALED_CARD.year));
        await expect(song.getByText('okładka'), kind).toBeVisible();
        await expect(tv.getByTestId('timeline-box').getByTestId(mark).first(), kind).toBeVisible();
        await expect(tv.getByTestId(result).first(), kind).toBeVisible();
        await expect(tv.getByTestId('tv-game'), kind).not.toContainText('Oś czasu');
        await expect(tv.getByText(/Karta (zostaje|odpada)/), kind).toHaveCount(0);
        await tv.screenshot({
          path: test.info().outputPath(`reveal-${kind}-${sizeName(size)}.png`),
        });
        const revealParts = await turnPartsOf(tv);
        expect({
          kind,
          tab: placeOf(revealParts.tab),
          song: placeOf(revealParts.song),
          timelineBox: placeOf(revealParts.timelineBox),
        }).toEqual({
          kind,
          tab: placeOf(turnParts.tab),
          song: placeOf(turnParts.song),
          timelineBox: placeOf(turnParts.timelineBox),
        });
        expect({
          kind,
          pageScrolls: revealParts.pageScrolls,
          tabIsCut: revealParts.tab.isCut,
          songIsCut: revealParts.song.isCut,
        }).toEqual({ kind, pageScrolls: false, tabIsCut: false, songIsCut: false });
      }
    },
  );
}

const withActiveName = (tvView: PlayingTvView, name: string, phone: boolean): PlayingTvView => ({
  ...tvView,
  players: tvView.players.map((player) => (player.id === 'kasia' ? { ...player, name, phone } : player)),
});

for (const { player, phone, name } of [
  { player: 'a player with a phone', phone: true, name: 'Kasia' },
  { player: 'a player with a phone and the widest name', phone: true, name: 'Wmmmmmmmmm' },
  { player: 'a Phoneless player', phone: false, name: 'Kasia' },
  { player: 'a Phoneless player with the widest name', phone: false, name: 'Wmmmmmmmmm' },
]) {
  test(
    `the player tab of ${player} looks the same in the Turn and the Reveal at every screen size`,
    { tag: '@desktop-only' },
    async ({ party }) => {
      const tv = await party.openTv();

      for (const size of SIZES) {
        await test.step(sizeName(size), async () => {
          const tab = tv.getByTestId('player-tab');
          const selection = view({ clock: clockOf('selection', 41_000, 60_000) });
          await showTurn(tv, withActiveName(selection, name, phone), size);
          const turn = await tabContentOf(tv);

          for (const { outcome, outcomeText } of [
            { outcome: 'right', outcomeText: 'dobre miejsce' },
            { outcome: 'wrong', outcomeText: 'złe miejsce' },
          ] as const) {
            await showTurn(tv, withActiveName(revealOf({ outcome }), name, phone), size);
            await expect(tab.getByTestId('active-player')).toHaveText(name);
            await expect(tab.getByText('Teraz gra')).toBeVisible();
            await expect(tab.getByTestId('reveal-outcome')).toHaveText(outcomeText);
            await expect(tv.getByTestId('host-step')).toHaveCount(0);
            await tv.screenshot({
              path: test.info().outputPath(`tab-${name}-${outcome}-${sizeName(size)}.png`),
            });
            const reveal = await tabContentOf(tv);

            expect(reveal.tab).toEqual(turn.tab);
            expect(reveal.avatar).toEqual(turn.avatar);
            expect(reveal.name?.fontSize).toBe(turn.name?.fontSize);
            expect(reveal.name?.left).toBe(turn.name?.left);
            expect(reveal.outcome?.left).toBe(reveal.name?.left);
            expect(reveal.outcome?.top).toBeGreaterThanOrEqual(reveal.name?.bottom ?? Infinity);
            expect(reveal.outcome?.bottom).toBeLessThan(reveal.tab?.bottom ?? 0);
            expect(reveal.name?.right).toBeLessThan(reveal.tab?.right ?? 0);
          }
        });
      }
    },
  );
}

const LOGO_TEXT = 'MUSICPARTY';

const HOST_PLAYS = 'host gra za Kasia';

const HEADER_CASES: {
  marks: string[];
  phone: boolean;
  table: Partial<TableView>;
}[] = [
  { marks: [], phone: true, table: {} },
  { marks: [HOST_PLAYS], phone: false, table: {} },
  { marks: ['Ostatnia runda'], phone: true, table: { lastRound: true } },
  { marks: [HOST_PLAYS, 'Ostatnia runda'], phone: false, table: { lastRound: true } },
  { marks: [HOST_PLAYS, 'Dogrywka: Kasia, Ola'], phone: false, table: { tieBreak: ['kasia', 'ola'] } },
];

const headerPlacesOf = async (tv: Page) => {
  const header = tv.locator('header');

  return {
    header: await header.boundingBox(),
    logo: await header.getByRole('img', { name: 'Music Party' }).boundingBox(),
    rules: await header.getByTestId('rules-open').boundingBox(),
    fullscreen: await header.getByTestId('fullscreen-toggle').boundingBox(),
  };
};

test(
  'the header of the Reveal has only the marks that apply, and its logo and buttons stay in place',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    const header = tv.locator('header');

    for (const size of SIZES) {
      for (const { marks, phone, table } of HEADER_CASES) {
        await test.step(`${marks.join(' + ') || 'no marks'} at ${sizeName(size)}`, async () => {
          const withHeader = (tvView: PlayingTvView): PlayingTvView => ({
            ...withActiveName(tvView, 'Kasia', phone),
            table: tvView.table && { ...tvView.table, collections: ['Original', 'Disco Polo'], ...table },
          });
          await showTurn(tv, withHeader(view({})), size);
          await expect(header).toHaveText([LOGO_TEXT, 'Runda 4', 'Original + Disco Polo', ...marks].join(''));
          const turnPlaces = await headerPlacesOf(tv);

          await showTurn(tv, withHeader(revealOf({ outcome: 'right' })), size);
          await expect(header).toHaveText([LOGO_TEXT, ...marks].join(''));
          expect(await headerPlacesOf(tv)).toEqual(turnPlaces);
        });
      }
    }
  },
);

const LIME = /rgb\(184, 241, 90\)/;

const LONG_TIMELINE = { activeCards: 19, position: 7 };

const GIVEN_ANSWER = { ...TYPED_ANSWER, verdict: 'given', tokenGranted: true } as const;

const boxOf = async (tv: Page, testId: string) => {
  const box = await tv.getByTestId(testId).boundingBox();

  return box && { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width) };
};

const isWholeInTimelineWindow = (tv: Page, testId: string) =>
  tv.getByTestId(testId).evaluate((element) => {
    const shown = element.closest('[data-testid="timeline-window"]')?.getBoundingClientRect();
    const rect = element.getBoundingClientRect();

    return (
      !!shown &&
      rect.top >= shown.top &&
      rect.bottom <= shown.bottom &&
      rect.left >= shown.left &&
      rect.right <= shown.right
    );
  });

test(
  'on a long Timeline the Reveal keeps the rows of the Confirmed selection, and the "?" card turns into the new card',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    const rowsBar = tv.getByTestId('timeline-rows-bar');
    await showTurn(tv, view({ activeCards: 19, confirmedSelection: LONG_TIMELINE.position }));
    await expect(rowsBar).toHaveAccessibleName('Widać rzędy 2-3 z 4');
    const mystery = await boxOf(tv, 'mystery-card');

    await showTurn(tv, revealOf({ outcome: 'right', answer: GIVEN_ANSWER, ...LONG_TIMELINE }));
    const card = tv.getByTestId('reveal-timeline').getByTestId('reveal-card-landed');
    await expect(card).toContainText(REVEALED_CARD.title);
    await expect(rowsBar).toHaveAccessibleName('Widać rzędy 2-3 z 4');
    expect(await boxOf(tv, 'reveal-card-landed')).toEqual(mystery);
    await tv.screenshot({ path: test.info().outputPath('long-reveal.png') });

    await expect(card).toHaveCSS('box-shadow', LIME);
    const tag = card.getByTestId('reveal-tag');
    await expect(tag).toHaveText('Kasia');
    const [cardBox, tagBox] = [await card.boundingBox(), await tag.boundingBox()];
    const onTopEdge = !!cardBox && !!tagBox && tagBox.y < cardBox.y && tagBox.y + tagBox.height > cardBox.y;
    expect(onTopEdge, 'the tag sits on the top edge of the card').toBe(true);
    expect(await isWholeInTimelineWindow(tv, 'reveal-tag')).toBe(true);
  },
);

test(
  'a Dropped card and a Stolen card show whole in the rows of the Confirmed selection on a long Timeline',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();

    for (const { kind, tvView, mark, rows } of [
      {
        kind: 'a Dropped card',
        tvView: revealOf({
          outcome: 'wrong',
          answer: { ...TYPED_ANSWER, verdict: 'pending', tokenGranted: false },
          ...LONG_TIMELINE,
        }),
        mark: 'reveal-card-falling',
        rows: 'Widać rzędy 2-3 z 4',
      },
      {
        kind: 'a Stolen card',
        tvView: revealOf({ outcome: 'wrong', stolenBy: 'tomek', ...LONG_TIMELINE }),
        mark: 'reveal-card-flying',
        rows: 'Widać rzędy 2-3 z 5',
      },
    ]) {
      await test.step(kind, async () => {
        await showTurn(tv, tvView);
        await expect(tv.getByTestId('reveal-timeline').getByTestId(mark)).toContainText(REVEALED_CARD.title);
        await expect(tv.getByTestId('timeline-rows-bar')).toHaveAccessibleName(rows);
        await tv.screenshot({ path: test.info().outputPath(`long-reveal-${mark}.png`) });
        expect(await isWholeInTimelineWindow(tv, mark)).toBe(true);
        const falls = mark === 'reveal-card-falling';
        await expect(tv.getByTestId('reveal-tag')).toHaveCount(falls ? 1 : 0);

        if (falls) {
          expect(await isWholeInTimelineWindow(tv, 'reveal-tag')).toBe(true);
        }
      });
    }
  },
);

test(
  'the Steal shows whole on the Timeline of the Active player, beside a full row too',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();

    for (const size of SIZES) {
      for (const activeCards of [1, 3, 4, 5]) {
        for (const { kind, changes, marks } of [
          { kind: 'won', changes: { outcome: 'wrong', stolenBy: 'tomek' }, marks: ['reveal-card-flying'] },
          {
            kind: 'missed',
            changes: { outcome: 'right', steals: [{ playerId: 'tomek', position: 0 }] },
            marks: ['reveal-card-landed'],
          },
          {
            kind: 'nobody',
            changes: { outcome: 'wrong', steals: [{ playerId: 'tomek', position: 0 }] },
            marks: ['reveal-card-falling'],
          },
        ] as const) {
          await test.step(`${kind}, ${activeCards} cards at ${sizeName(size)}`, async () => {
            const answer = { ...TYPED_ANSWER, verdict: 'none', tokenGranted: false } as const;
            const tvView = revealOf({
              activeCards,
              position: Math.min(activeCards, 3),
              answer,
              ...changes,
              steals: [...('steals' in changes ? changes.steals : [{ playerId: 'tomek', position: 0 }])],
            });
            await showTurn(tv, tvView, size);
            await tv.screenshot({ path: test.info().outputPath(`steal-${kind}-${activeCards}-${sizeName(size)}.png`) });
            await expect(tv.getByTestId('steal-position')).toHaveAttribute(
              'data-state',
              kind === 'won' ? 'won' : 'missed',
            );

            for (const mark of [...marks, 'steal-position']) {
              expect(await isWholeInTimelineWindow(tv, mark), mark).toBe(true);
            }

            expect(await placesOverlap(tv)).toBe(false);
          });
        }
      }
    }
  },
);

test(
  'a new card in the last row keeps its place, and the answer under the rows cuts the row above it',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    const last = { activeCards: 19, position: 19 };
    await showTurn(tv, view({ activeCards: 19, confirmedSelection: last.position }));
    await expect(tv.getByTestId('timeline-rows-bar')).toHaveAccessibleName('Widać rzędy 3-4 z 4');

    const answer = { ...TYPED_ANSWER, verdict: 'pending', tokenGranted: false } as const;
    await showTurn(tv, revealOf({ outcome: 'right', answer, ...last }));
    await expect(tv.getByTestId('reveal-card-landed')).toContainText(REVEALED_CARD.title);
    await expect(tv.getByTestId('timeline-rows-bar')).toHaveAccessibleName('Widać rzędy 3-4 z 4');
    await tv.screenshot({ path: test.info().outputPath('long-reveal-last-row.png') });
    expect(await isWholeInTimelineWindow(tv, 'reveal-card-landed')).toBe(true);
    expect(await isWholeInTimelineWindow(tv, 'reveal-tag')).toBe(true);
    await expect(tv.getByTestId('reveal-answer')).toBeInViewport({ ratio: 1 });
  },
);

test(
  'an answer of one line under the rows cuts no artist of the row above the new card',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();

    for (const size of SIZES) {
      await test.step(sizeName(size), async () => {
        await showTurn(tv, revealOf({ outcome: 'right', activeCards: 9, position: 6 }), size);
        await tv.screenshot({ path: test.info().outputPath(`artists-${sizeName(size)}.png`) });
        const windowTop = (await tv.getByTestId('timeline-window').boundingBox())!.y;
        const artistTop = (await tv.getByTestId('tv-card').first().locator('> *').first().boundingBox())!.y;
        expect(artistTop).toBeGreaterThanOrEqual(windowTop);
      });
    }
  },
);

const CARD_SPACE_AT_810 = 12;

const OPEN_VERDICT = { ...TYPED_ANSWER, verdict: 'pending', tokenGranted: false } as const;

const cardBoxesOf = (tv: Page) =>
  tv
    .getByTestId('timeline-box')
    .getByTestId('tv-card')
    .evaluateAll((cards) =>
      cards.map((card) => {
        const { x, y, width, height } = card.getBoundingClientRect();

        return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
      }),
    );

test(
  'the cards keep their boxes of the Turn in a Reveal with the answer under them at every screen size',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();

    for (const size of SIZES) {
      await test.step(sizeName(size), async () => {
        await showTurn(tv, view({ activeCards: 2, confirmedSelection: 1 }), size);
        const turnCards = await cardBoxesOf(tv);

        await showTurn(tv, revealOf({ outcome: 'wrong', answer: OPEN_VERDICT, activeCards: 2, position: 1 }), size);
        await expect(tv.getByTestId('verdict-give')).toBeVisible();
        expect(await cardBoxesOf(tv)).toEqual(turnCards);
      });
    }
  },
);

test(
  'the place of a Dropped card closes after its fall on a short and on a long Timeline',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();

    for (const { kind, tvView, before } of [
      {
        kind: 'a short Timeline',
        tvView: revealOf({ outcome: 'wrong', answer: OPEN_VERDICT, activeCards: 2, position: 1 }),
        before: 0,
      },
      {
        kind: 'a long Timeline',
        tvView: revealOf({ outcome: 'wrong', answer: OPEN_VERDICT, ...LONG_TIMELINE }),
        before: LONG_TIMELINE.position - 1,
      },
    ]) {
      await test.step(kind, async () => {
        await tv.emulateMedia({ reducedMotion: 'reduce' });
        await showTurn(tv, tvView);
        await expect(tv.getByTestId('reveal-card-falling')).toBeVisible();
        await tv.emulateMedia({ reducedMotion: 'no-preference' });
        await tv.evaluate(() =>
          document
            .getAnimations()
            .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity)
            .forEach((animation) => animation.finish()),
        );

        const cards = await cardBoxesOf(tv);
        const [left, right] = [cards[before], cards[before + 1]];
        expect({ sameRow: right.y === left.y, space: right.x - (left.x + left.width) }).toEqual({
          sameRow: true,
          space: CARD_SPACE_AT_810,
        });
      });
    }
  },
);

test(
  'on a 21:9 screen a Reveal of a Target of 15 shows 8 + 7 cards with no scroll',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    const tvView = revealOf({ outcome: 'right', answer: GIVEN_ANSWER, activeCards: 14, position: 7 });
    await showTurn(tv, tvView, { width: 2560, height: 1080 });
    const timeline = tv.getByTestId('reveal-timeline');
    await expect(timeline.getByTestId('reveal-card-landed')).toBeVisible();
    await tv.screenshot({ path: test.info().outputPath('reveal-15-at-21x9.png') });
    const rowTops = await timeline
      .locator('[data-testid="tv-card"], [data-testid="reveal-card-landed"]')
      .evaluateAll((items) => items.map((item) => Math.round(item.getBoundingClientRect().top)));
    const cardsPerRow = [...new Set(rowTops)].map((top) => rowTops.filter((other) => other === top).length);
    expect(cardsPerRow).toEqual([8, 7]);
    await expect(tv.getByTestId('timeline-rows-bar')).toHaveCount(0);
    expect(await timelineLayoutOf(tv, 'reveal-timeline')).toEqual({ rows: 2, ...FITS });
  },
);

const partBoxOf = async (part: Locator) => (await part.boundingBox())!;

test(
  'the player list of 9 players can scroll, and two host buttons of a row cover nothing at every screen size',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();

    await test.step('the list of 9 players scrolls', async () => {
      await showTurn(tv, view({}));
      const rows = tv.getByTestId('tv-player');
      await expect(rows).toHaveCount(9);
      const list = tv.getByRole('list').filter({ has: rows.first() });
      expect(await list.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
      await list.evaluate((el) => el.scrollTo(0, el.scrollHeight));
      await expect(rows.nth(6)).toBeInViewport();
    });

    for (const size of SIZES) {
      for (const cardCount of [9, 18]) {
        await test.step(`buttons with ${cardCount} cards at ${sizeName(size)}`, async () => {
          const tvView = view({ steal: { ...STEAL_WINDOW, thief: null } });
          const monika = {
            name: 'Monika',
            phone: false,
            tokens: 5,
            timeline: cards(cardCount),
            canSteal: true,
            canTrade: true,
          };
          await showTurn(
            tv,
            { ...tvView, players: tvView.players.map((player, i) => (i === 0 ? { ...player, ...monika } : player)) },
            size,
          );
          const player = tv.getByTestId('tv-player').first();
          const name = player.getByText('Monika', { exact: true }).last();
          const lastToken = player.getByRole('img', { name: /żeton/ }).locator('span').last();
          const steal = await partBoxOf(player.getByTestId('row-steal'));
          const trade = await partBoxOf(player.getByTestId('row-trade'));
          expect(trade.x).toBeCloseTo(steal.x, 0);
          expect(trade.width).toBeCloseTo(steal.width, 0);
          expect(trade.y - (steal.y + steal.height)).toBeCloseTo(6, 0);

          for (const part of [name, lastToken]) {
            const box = await partBoxOf(part);
            expect(box.x + box.width, 'left of the buttons').toBeLessThanOrEqual(steal.x);
          }

          const count = await partBoxOf(player.getByTestId('tv-card-count'));
          expect(count.x, 'right of the buttons').toBeGreaterThanOrEqual(steal.x + steal.width);

          const isNameInFull = await name.evaluate((el) => el.scrollWidth <= el.clientWidth);
          expect(isNameInFull, 'the name is in full').toBe(true);
        });
      }
    }
  },
);

test(
  'the chips of a player row cover neither its buttons nor its card count, in both languages at every screen size',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    const thief = (playerId: string) => ({ playerId, selecting: true, selection: null });
    const steals = {
      selecting: { ...STEAL_WINDOW, frozen: true, thief: thief('tomek') },
      'selecting, Phoneless': { ...STEAL_WINDOW, frozen: true, thief: thief('marta') },
      confirmed: { ...STEAL_WINDOW, thief: null, confirmedSelections: [{ playerId: 'marta', position: 1 }] },
    };
    const phoneless = { phone: false, away: false, tokens: 5, canTrade: true };

    const withAllChips = (steal: StealWindow, hasButtons: boolean): PlayingTvView => {
      const tvView = view({ steal });

      return {
        ...tvView,
        players: tvView.players.map((player) => ({
          ...player,
          away: true,
          timeline: cards(18),
          ...(hasButtons && player.id === 'marta' && phoneless),
          ...(hasButtons && player.id === 'darek' && { ...phoneless, canSteal: steal.thief === null }),
        })),
        table: tvView.table && { ...tvView.table, turnSkip: ['tomek', 'marta', 'darek'] },
      };
    };

    for (const lang of ['pl', 'en']) {
      await tv.evaluate((value) => localStorage.setItem('music-party-tv-lang', value), lang);

      for (const size of [...SIZES, { width: 1024, height: 768 }]) {
        const hasRoomForChipAndButtons = size.width > 1024;

        for (const [step, steal] of Object.entries(steals)) {
          await showTurn(tv, withAllChips(steal, hasRoomForChipAndButtons), size);
          await expect(tv.getByTestId('tv-steal-tag')).toBeVisible();
          const covering = await tv.getByTestId('tv-player').evaluateAll((rows) =>
            rows.flatMap((row) => {
              const chips = [
                ...row.querySelectorAll(
                  '[data-testid="tv-steal-tag"], [data-testid="tv-turn-skip"], [data-testid="tv-away"], [data-testid="tv-next"]',
                ),
              ];
              const others = [...row.querySelectorAll('button, [data-testid="tv-card-count"]')];
              const left = Math.min(...others.map((part) => part.getBoundingClientRect().left));

              return chips
                .filter((chip) => chip.getBoundingClientRect().right > left || chip.scrollWidth > chip.clientWidth)
                .map((chip) => chip.textContent);
            }),
          );
          expect(covering, `${lang}, ${sizeName(size)}, ${step}`).toEqual([]);
        }
      }
    }
  },
);

const pausedOf = (tvView: PlayingTvView): PlayingTvView => ({
  ...tvView,
  table: tvView.table && { ...tvView.table, paused: true },
});

const PAUSED_VIEWS = [
  { step: 'Selection', tvView: view({ clock: { ...clockOf('selection', 41_000, 60_000), frozen: true } }) },
  { step: 'Selection for a Phoneless player', tvView: view({ activePhone: false }) },
  { step: 'Answer step for a Phoneless player', tvView: view({ activePhone: false, confirmedSelection: 1 }) },
  { step: 'Steal window', tvView: view({ steal: { ...STEAL_WINDOW, frozen: true, thief: null } }) },
  { step: 'Reveal with an open Verdict', tvView: REVEAL_KINDS[2].tvView },
  { step: 'music problem', tvView: { ...view({}), problem: 'speaker-offline' } },
] satisfies { step: string; tvView: PlayingTvView }[];

const usableControlsOf = (tv: Page) =>
  tv.getByTestId('tv-game').evaluate((game) => {
    const controls = [...game.querySelectorAll<HTMLElement>('button:enabled, input:enabled, a[href], [tabindex]')];
    const idsOf = (elements: HTMLElement[]) => elements.map((element) => element.dataset.testid);

    return {
      clickable: idsOf(
        controls.filter((control) => {
          const { x, y, width, height } = control.getBoundingClientRect();

          return control.contains(document.elementFromPoint(x + width / 2, y + height / 2));
        }),
      ),
      focusable: idsOf(
        controls.filter((control) => {
          control.focus();

          return document.activeElement === control;
        }),
      ),
    };
  });

test(
  'a pause covers all but the bottom bar and the two header buttons, in every step at every screen size',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    const usable = ['rules-open', 'fullscreen-toggle', 'pause-toggle', 'game-settings-open'];

    for (const size of SIZES) {
      for (const { step, tvView } of PAUSED_VIEWS) {
        await test.step(`${step} at ${sizeName(size)}`, async () => {
          await showTurn(tv, pausedOf(tvView), size);
          const cover = tv.getByTestId('paused-cover');
          await expect(cover).toHaveText('PauzaGra wstrzymana. Muzyka stoi, a telefony czekają na hosta.');
          await tv.screenshot({ path: test.info().outputPath(`pause-${step}-${sizeName(size)}.png`) });

          const coverBox = await partBoxOf(cover);
          const main = await partBoxOf(tv.getByTestId('tv-game').locator('main'));
          const footer = await partBoxOf(tv.getByTestId('tv-game').locator('footer'));
          expect({ x: coverBox.x, y: coverBox.y, width: coverBox.width }).toEqual({ x: 0, y: 0, width: size.width });
          expect(coverBox.y + coverBox.height).toBeGreaterThanOrEqual(main.y + main.height);
          expect(coverBox.y + coverBox.height).toBeLessThanOrEqual(footer.y);
          expect(await cover.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
          expect(await usableControlsOf(tv)).toEqual({ clickable: usable, focusable: usable });
        });
      }
    }
  },
);
