import type { Locator, Page } from '@playwright/test';

import { TV_LANG_KEY } from '../src/frontend/tv/tvLang';
import { AVATARS } from '../src/shared/avatars';
import type {
  AnswerView,
  AskStep,
  ClockView,
  TvView,
  PublicCard,
  RevealView,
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
  clock = null,
  ask = null,
  paused = false,
  activePhone = true,
}: {
  activeCards?: number;
  confirmedSelection?: number | null;
  selection?: number | null;
  steal?: StealWindow | null;
  clock?: ClockView | null;
  ask?: AskStep | null;
  paused?: boolean;
  activePhone?: boolean;
}): TvView => {
  const list = players(activeCards, activePhone);
  const playerAfterKasia = list[list.findIndex(({ id }) => id === 'kasia') + 1].id;
  const table: TableView = {
    paused,
    turnSkip: [],
    round: 4,
    target: 10,
    order: list.map(({ id }) => id),
    collections: [],
    turn: {
      playerId: 'kasia',
      cardKey: 'card-1',
      step: steal ? 'stealing' : 'placing',
      position: steal ? 2 : null,
      confirmedSelection,
      selection,
      steal,
      clock,
      ask,
      reveal: null,
    },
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
    revealedSpotifyId: null,
    target: 10,
    settings: DEFAULT_SETTINGS,
    standings: null,
    next: { kind: 'turn', playerId: playerAfterKasia },
  };
};

const showTurn = async (tv: Page, tvView: TvView, size = { width: 1440, height: 810 }): Promise<void> => {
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

const stealOf = (confirmedSelections: StealWindow['confirmedSelections'], selecting = false): StealWindow => ({
  remainingMs: 6_000,
  frozen: false,
  durationMs: 10_000,
  confirmedSelections,
  thief: { playerId: 'tomek', selecting },
  passed: [],
});

test(
  'the player list shows the turn order, the places and who is next',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    await showTurn(tv, view({}));
    const rows = tv.getByTestId('tv-player');
    await expect(rows).toHaveCount(9);
    await expect(rows.locator('xpath=./div/span[1]')).toHaveText(['1', '2', '3', '4', '5', '6', '7', '8', '9']);
    await expect(rows.nth(0)).toContainText('Tomek');
    await expect(rows.nth(6)).toContainText('Kasia');
    expect(await rows.evaluateAll((all) => all.map((row) => row.getAttribute('data-place')))).toEqual([
      '4',
      '2',
      '3',
      '5',
      '8',
      '7',
      '6',
      '1',
      '9',
    ]);
    await expect(rows.nth(7).getByTestId('tv-place')).toHaveText('#1');
    await expect(tv.getByTestId('tv-next')).toHaveCount(1);
    await expect(rows.nth(7).getByTestId('tv-next')).toHaveText('następny');
    await expect(tv.getByTestId('players-goal')).toHaveText('kolejność tur · do wygranej 10');
    const list = tv.getByRole('list').filter({ has: rows.first() });
    expect(await list.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    await list.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await expect(rows.nth(6)).toBeInViewport();
  },
);

test(
  'a confirmed steal shows its card in the position and a tag on the thief',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    await showTurn(tv, view({ steal: stealOf([{ playerId: 'tomek', position: 1 }]) }));
    const card = tv.getByTestId('tv-timeline').getByTestId('steal-position');
    await expect(card).toContainText('Kradzież');
    await expect(card).toContainText('Tomek');
    await expect(card).toContainText('−1 żeton');
    await expect(tv.getByTestId('tv-steal-tag')).toHaveText('kradnie 1970–1973');
    await expect(tv.getByTestId('tv-player').filter({ hasText: 'Tomek' }).getByTestId('tv-steal-tag')).toBeVisible();
  },
);

test('a thief who is still choosing has no card yet', { tag: '@desktop-only' }, async ({ party }) => {
  const tv = await party.openTv();
  await showTurn(tv, view({ steal: stealOf([], true) }));
  await expect(tv.getByTestId('steal-position')).toHaveCount(0);
  await expect(tv.getByTestId('tv-steal-tag')).toHaveText('kradnie · wybiera miejsce…');
});

const clockOf = (name: ClockView['name'], remaining: number, duration: number): ClockView => ({
  name,
  remainingMs: remaining,
  frozen: false,
  durationMs: duration,
});

test(
  'the TV shows the position call while the player selects a position',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    await showTurn(tv, view({ clock: clockOf('selection', 41_000, 60_000) }));
    await expect(tv.getByTestId('selection-countdown')).toContainText('Wybiera miejsce');
    await expect(tv.getByTestId('selection-countdown').getByRole('timer')).toHaveAccessibleName('41 s');
    await expect(tv.getByTestId('turn-state')).toHaveCount(0);
    await expect(tv.getByTestId('mystery-card')).toHaveCount(0);
  },
);

test(
  'the card of the Turn shows on the timeline only after a Confirmed selection',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    const timeline = tv.getByTestId('tv-timeline');
    await showTurn(tv, view({ selection: 1, clock: clockOf('selection', 41_000, 60_000) }));
    await expect(timeline.getByTestId('tv-card')).toHaveCount(3);
    await expect(tv.getByTestId('mystery-card')).toHaveCount(0);
    await showTurn(tv, view({ confirmedSelection: 1, ask: 'open', clock: clockOf('ask', 8_000, 10_000) }));
    await expect(timeline.getByTestId('mystery-card')).toHaveAttribute('data-pointed', 'true');
  },
);

test('the TV shows the title call while the player types', { tag: '@desktop-only' }, async ({ party }) => {
  const tv = await party.openTv();
  await showTurn(tv, view({ confirmedSelection: 1, clock: clockOf('answerStep', 12_000, 20_000) }));
  await expect(tv.getByTestId('answer-step-countdown')).toContainText('Wpisuje tytuł…');
  await expect(tv.getByTestId('answer-step-countdown').getByRole('timer')).toHaveAccessibleName('12 s');
  await expect(tv.getByTestId('tv-timeline').getByTestId('mystery-card')).toHaveAttribute('data-pointed', 'true');
});

test('the steal window has the call and the ring', { tag: '@desktop-only' }, async ({ party }) => {
  const tv = await party.openTv();
  await showTurn(tv, view({ steal: { ...stealOf([]), thief: null } }));
  await expect(tv.getByTestId('steal-countdown')).toContainText('Kradnę!');
  await expect(tv.getByTestId('steal-countdown').getByRole('timer')).toBeVisible();
});

test('a thief who selects stops the steal clock', { tag: '@desktop-only' }, async ({ party }) => {
  const tv = await party.openTv();
  await showTurn(tv, view({ steal: stealOf([], true), clock: clockOf('thiefSelection', 8_000, 10_000) }));
  await expect(tv.getByTestId('thief-countdown')).toContainText('Czas stoi…');
  await expect(tv.getByTestId('steal-stands')).toHaveText('zegar kradzieży stoi · zostało 6 s');
  await expect(tv.getByTestId('thief-countdown').getByRole('timer')).toHaveAccessibleName('8 s');
  await expect(tv.getByTestId('steal-countdown')).toHaveCount(0);
});

test(
  'a turn of a Phoneless player shows the step tile, the chip and Positions of 68 px',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    await showTurn(tv, view({ activePhone: false, clock: clockOf('selection', 41_000, 60_000) }));
    await expect(tv.getByTestId('host-plays-for')).toHaveText('host gra za Kasia');
    await expect(tv.getByTestId('host-step')).toHaveText('Wskaż miejsce');
    await expect(tv.getByTestId('turn-song')).toContainText('piosenka gra');
    await expect(tv.getByTestId('turn-song')).toContainText('Wybór miejsca · 41 s');
    await expect(tv.getByTestId('turn-state')).toHaveCount(0);
    await expect(tv.getByTestId('selection-seconds')).toHaveText('41');
    await expect(tv.getByTestId('mystery-card')).toHaveCount(0);
    await expect(tv.getByTestId('host-position-0')).toHaveText('Tutaj');
    expect((await tv.getByTestId('host-position-0').boundingBox())?.width).toBe(68);
    await tv.getByTestId('host-position-2').click();
    await expect(tv.getByTestId('host-position-2')).toHaveAttribute('aria-pressed', 'true');
    await expect(tv.getByTestId('host-position-2')).toContainText('Kasia');
    await expect(tv.getByTestId('host-place-confirm')).toBeEnabled();
  },
);

test(
  'the Answer step of a Phoneless player shows the next step and the live clock',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    await showTurn(
      tv,
      view({ activePhone: false, confirmedSelection: 1, clock: clockOf('answerStep', 12_000, 20_000) }),
    );
    await expect(tv.getByTestId('host-step')).toHaveText('Zapytaj o tytuł');
    await expect(tv.getByTestId('turn-song')).toContainText('Tytuł i wykonawca · 12 s');
    await expect(tv.getByTestId('turn-state')).toHaveCount(0);
    await expect(tv.getByTestId('answer-step-seconds')).toHaveText('12');
    await expect(tv.getByTestId('host-position-1')).toHaveAttribute('aria-pressed', 'true');
    await expect(tv.getByTestId('host-play')).toContainText('Po 20 s miejsce zostanie wysłane bez odpowiedzi.');
  },
);

test(
  'the step tile of a Phoneless player follows the language of the TV',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    await tv.evaluate((key) => localStorage.setItem(key, 'en'), TV_LANG_KEY);
    await showTurn(tv, view({ activePhone: false, clock: clockOf('selection', 41_000, 60_000) }));
    await expect(tv.getByTestId('host-step')).toHaveText('Select the position');
    await showTurn(
      tv,
      view({ activePhone: false, confirmedSelection: 1, clock: clockOf('answerStep', 12_000, 20_000) }),
    );
    await expect(tv.getByTestId('host-step')).toHaveText('Ask for the title');
  },
);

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

test('up to 4 places show big cards of 200x200 in one row', { tag: '@desktop-only' }, async ({ party }) => {
  const tv = await party.openTv();
  await showTurn(tv, view({ activeCards: 3, confirmedSelection: 1 }));
  await expect(tv.getByTestId('tv-timeline').getByTestId('mystery-card')).toBeVisible();
  const rows = await timelineRowsOf(tv);
  expect({ card: rows.card, perRow: rows.perRow, hasBar: rows.hasBar }).toEqual({
    card: { width: 200, height: 200 },
    perRow: 4,
    hasBar: false,
  });
});

for (const { size, card, perRow } of [
  { size: { width: 1440, height: 810 }, card: { width: 140, height: 162 }, perRow: 5 },
  { size: { width: 1920, height: 1080 }, card: { width: 187, height: 216 }, perRow: 5 },
  { size: { width: 1280, height: 720 }, card: { width: 124, height: 144 }, perRow: 5 },
  { size: { width: 2560, height: 1080 }, card: { width: 187, height: 216 }, perRow: 8 },
]) {
  test(
    `a long timeline keeps one card size and shows two rows of ${perRow} at ${size.width}x${size.height}`,
    { tag: '@desktop-only' },
    async ({ party }) => {
      const tv = await party.openTv();
      await showTurn(tv, view({ activeCards: 19, clock: clockOf('selection', 41_000, 60_000) }), size);
      await expect(tv.getByTestId('tv-timeline').getByTestId('tv-card')).toHaveCount(19);
      await tv.screenshot({ path: test.info().outputPath(`long-timeline-${size.width}x${size.height}.png`) });
      const rows = await timelineRowsOf(tv);
      expect(rows).toEqual({
        card,
        perRow,
        shown: cards(2 * perRow).map(({ artist, year, title }) => `${artist}${year}${title}`),
        hasBar: true,
        pageScrolls: false,
        onScreen: true,
      });
    },
  );
}

for (const size of SIZES) {
  test(
    `a long timeline fits above the host panel of a Steal window at ${size.width}x${size.height}`,
    { tag: '@desktop-only' },
    async ({ party }) => {
      const tv = await party.openTv();
      await showTurn(tv, view({ activeCards: 19, activePhone: false, steal: stealOf([]) }), size);
      await expect(tv.getByTestId('host-play')).toHaveAttribute('data-step', 'steal');
      await tv.screenshot({ path: test.info().outputPath(`long-steal-${size.width}x${size.height}.png`) });
      const { shown, pageScrolls, onScreen } = await timelineRowsOf(tv);
      expect({ shown: shown.length, pageScrolls, onScreen }).toEqual({ shown: 10, pageScrolls: false, onScreen: true });
      const panel = await tv.getByTestId('host-play').boundingBox();
      expect(panel && panel.y + panel.height <= size.height, 'the panel is on screen').toBe(true);
    },
  );
}

test(
  'after a Confirmed selection the timeline scrolls so that the row of the "?" card is on top',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    const timeline = tv.getByTestId('tv-timeline');
    const shownYears = async () =>
      (await timelineRowsOf(tv)).shown.map((text) => (text?.includes('?') ? '?' : text?.match(/\d{4}/)?.[0]));
    await showTurn(tv, view({ activeCards: 19, clock: clockOf('selection', 41_000, 60_000) }));
    await expect(timeline.getByRole('img')).toHaveAccessibleName('Widać rzędy 1-2 z 4');
    expect(await shownYears()).toEqual(yearsOf(0, 10));

    await showTurn(tv, view({ activeCards: 19, confirmedSelection: 7, clock: clockOf('ask', 8_000, 10_000) }));
    await expect(timeline.getByRole('img')).toHaveAccessibleName('Widać rzędy 2-3 z 4');
    expect(await shownYears()).toEqual([...yearsOf(5, 2), '?', ...yearsOf(7, 7)]);

    await showTurn(tv, view({ activeCards: 19, confirmedSelection: 19, clock: clockOf('ask', 8_000, 10_000) }));
    await expect(timeline.getByRole('img')).toHaveAccessibleName('Widać rzędy 3-4 z 4');
    expect(await shownYears()).toEqual([...yearsOf(10, 9), '?']);
  },
);

test('the timeline scrolls in 0.7 s, and jumps with reduced motion', { tag: '@desktop-only' }, async ({ party }) => {
  const tv = await party.openTv();
  const grid = tv.getByTestId('timeline-window').locator('> div > div');
  await showTurn(tv, view({ activeCards: 19, confirmedSelection: 7 }));
  expect(await grid.evaluate((element) => getComputedStyle(element).transitionDuration)).toBe('0s');
  await tv.emulateMedia({ reducedMotion: 'no-preference' });
  expect(await grid.evaluate((element) => getComputedStyle(element).transitionDuration)).toBe('0.7s');
});

for (const size of SIZES) {
  test(
    `a turn of a Phoneless player and 15 cards keeps the board still at ${size.width}x${size.height}`,
    { tag: '@desktop-only' },
    async ({ party }) => {
      const tv = await party.openTv();
      await showTurn(tv, view({ activeCards: 15, activePhone: false, confirmedSelection: 7 }), size);
      await expect(tv.getByTestId('host-position-7')).toHaveAttribute('aria-pressed', 'true');
      await tv.screenshot({ path: test.info().outputPath(`tv-turn-${size.width}x${size.height}.png`) });
      expect(await timelineLayoutOf(tv)).toEqual({
        rows: 2,
        timelineScrolls: false,
        pageScrolls: false,
        inside: true,
        onScreen: true,
      });
      const panel = await tv.getByTestId('host-play').boundingBox();
      expect(panel && panel.y + panel.height <= size.height, 'the panel is on screen').toBe(true);
      expect(await tv.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(true);
    },
  );
}

const FITS = { timelineScrolls: false, pageScrolls: false, inside: true, onScreen: true };

for (const size of SIZES) {
  for (const activeCards of [6, 13]) {
    test(
      `a turn of a Phoneless player with ${activeCards} cards fits next to the host panel at ${size.width}x${size.height}`,
      { tag: '@desktop-only' },
      async ({ party }) => {
        const tv = await party.openTv();
        await showTurn(tv, view({ activeCards, activePhone: false, confirmedSelection: 1 }), size);
        await expect(tv.getByTestId('host-play')).toHaveAttribute('data-step', 'answerStep');
        await expect(tv.getByTestId('tv-timeline').getByTestId('tv-card')).toHaveCount(activeCards);
        expect(await timelineLayoutOf(tv)).toMatchObject(FITS);
      },
    );
  }
}

const REVEAL_POSITION = 3;

const wordsOf = (length: number): string => 'Bohemian Rhapsody Live At Wembley Stadium '.repeat(3).slice(0, length);

const ANSWER_OF_60_CHARACTERS = { title: wordsOf(30), artist: wordsOf(30) };

const LONGEST_ANSWER = { title: wordsOf(ANSWER_MAX_LENGTH), artist: wordsOf(ANSWER_MAX_LENGTH) };

type RevealLayout = 'reveal' | 'tightReveal';

const revealView = ({
  activeCards,
  layout,
  answer,
}: {
  activeCards: number;
  layout: RevealLayout;
  answer: { title: string; artist: string };
}): TvView => {
  const tvView = view({ activeCards, activePhone: false, confirmedSelection: REVEAL_POSITION });

  return {
    ...tvView,
    table: tvView.table && {
      ...tvView.table,
      turn: {
        ...tvView.table.turn,
        step: 'revealed',
        position: REVEAL_POSITION,
        reveal: {
          turnId: 'x',
          card: {
            title: "(I Can't Get No) Satisfaction - Mono Version",
            artist: 'Earth, Wind & Fire feat. The Emotions',
            year: 1960,
          },
          cover: null,
          outcome: 'wrong',
          answer: { ...answer, mode: 'type', verdict: 'pending', tokenGranted: false },
          steals: layout === 'tightReveal' ? [{ playerId: 'tomek', position: 5 }] : [],
          stolenBy: null,
        },
      },
    },
  };
};

const LAPTOP_HEIGHT = 810;

const ONE_ROW_OF_SMALL_CARDS_AT_720 = 7;

type RevealCase = { label: string; activeCards: number; layout: RevealLayout; answer: typeof LONGEST_ANSWER };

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

  for (const { label, activeCards, layout, answer } of cases) {
    test(
      `a reveal of ${activeCards} cards with the falling card, ${label} fits at ${size.width}x${size.height}`,
      { tag: '@desktop-only' },
      async ({ party }) => {
        const tv = await party.openTv();
        await showTurn(tv, revealView({ activeCards, layout, answer }), size);
        const timeline = tv.getByTestId('reveal-timeline');
        await expect(timeline.getByTestId('reveal-card-falling')).toBeVisible();
        await expect(tv.getByTestId('reveal-steal')).toHaveCount(layout === 'tightReveal' ? 1 : 0);
        expect(await isWholeInTimelineWindow(tv, 'reveal-card-falling'), 'the falling card is whole').toBe(true);
        await expect(tv.getByTestId('reveal-answer')).toBeInViewport({ ratio: 1 });
        expect(await tv.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(true);
      },
    );
  }

  test(
    `a reveal shows the whole longest answer at ${size.width}x${size.height}`,
    { tag: '@desktop-only' },
    async ({ party }) => {
      const tv = await party.openTv();
      await showTurn(tv, revealView({ activeCards: 3, layout: 'tightReveal', answer: LONGEST_ANSWER }), size);
      const answer = tv.getByTestId('reveal-answer-text');
      await expect(answer).toHaveText(`„${LONGEST_ANSWER.title}” · „${LONGEST_ANSWER.artist}”`);
      await expect(answer).toBeInViewport({ ratio: 1 });
      expect(await answer.evaluate((text) => text.scrollHeight <= text.clientHeight)).toBe(true);
    },
  );
}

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
  { step: 'Steal window', countdown: 'steal-countdown', tvView: view({ steal: { ...stealOf([]), thief: null } }) },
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

for (const size of [
  { width: 1920, height: 1080 },
  { width: 1440, height: 810 },
]) {
  test(
    `every step of the Turn keeps the player on the left and the song on the right, with nothing cut, at ${size.width}x${size.height}`,
    { tag: '@desktop-only' },
    async ({ party }) => {
      const tv = await party.openTv();
      const tabSizes: { step: string; width: number; height: number }[] = [];

      for (const { step, countdown, tvView } of TURN_STEPS) {
        await showTurn(tv, tvView, size);
        await expect(tv.getByTestId('player-tab').getByTestId('active-player'), step).toHaveText('Kasia');
        await expect(tv.getByTestId('turn-song').getByTestId(countdown), step).toBeVisible();
        await expect(tv.getByTestId('tv-game'), step).not.toContainText('Oś czasu');
        await expect(tv.getByTestId('tv-game'), step).not.toContainText('starsze');
        const { tab, song, timelineBox, pageScrolls, viewport } = await turnPartsOf(tv);
        await tv.screenshot({ path: test.info().outputPath(`${step}-${size.width}x${size.height}.png`) });

        expect({ step, pageScrolls, tabIsCut: tab.isCut, songIsCut: song.isCut }).toEqual({
          step,
          pageScrolls: false,
          tabIsCut: false,
          songIsCut: false,
        });
        expect(timelineBox.bottom <= viewport.height && timelineBox.right <= viewport.width, step).toBe(true);
        expect({ step, tabJoinsTimeline: tab.left === timelineBox.left && tab.bottom === timelineBox.top }).toEqual({
          step,
          tabJoinsTimeline: true,
        });
        expect(song.left >= tab.right && song.bottom <= timelineBox.top && song.right <= timelineBox.right, step).toBe(
          true,
        );
        tabSizes.push({ step, width: tab.right - tab.left, height: tab.bottom - tab.top });
      }

      const [first] = tabSizes;
      expect(tabSizes).toEqual(tabSizes.map(({ step }) => ({ ...first, step })));
    },
  );
}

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

const revealOf = ({
  outcome,
  answer,
  stolenBy = null,
  activeCards = 3,
  position = REVEAL_POSITION,
}: {
  outcome: RevealView['outcome'];
  answer: AnswerView | null;
  stolenBy?: string | null;
  activeCards?: number;
  position?: number;
}): TvView => {
  const tvView = view({ activeCards, confirmedSelection: position });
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
    table: tvView.table && {
      ...tvView.table,
      turn: {
        ...tvView.table.turn,
        step: 'revealed',
        position,
        reveal: {
          turnId: 'x',
          card: REVEALED_CARD,
          cover: null,
          outcome,
          answer,
          steals: stolenBy ? [{ playerId: stolenBy, position }] : [],
          stolenBy,
        },
      },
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
    result: 'reveal-token-won',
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
    tvView: revealOf({ outcome: 'wrong', answer: null, stolenBy: 'tomek' }),
    outcomeText: 'złe miejsce',
    mark: 'reveal-card-flying',
    result: 'reveal-steal',
  },
  {
    kind: 'a Dropped card after the time is up',
    tvView: revealOf({ outcome: 'timeout', answer: null }),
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
    `every Reveal keeps the player tab and the song in the boxes of the Turn at ${size.width}x${size.height}`,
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
        await expect(song.getByText('okładka ze Spotify'), kind).toBeVisible();
        await expect(tv.getByTestId('timeline-box').getByTestId(mark).first(), kind).toBeVisible();
        await expect(tv.getByTestId(result).first(), kind).toBeVisible();
        await expect(tv.getByTestId('tv-game'), kind).not.toContainText('Oś czasu');
        await expect(tv.getByText(/Karta (zostaje|odpada)/), kind).toHaveCount(0);
        await tv.screenshot({
          path: test.info().outputPath(`reveal-${kind}-${size.width}x${size.height}.png`),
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

const withActiveName = (tvView: TvView, name: string, phone: boolean): TvView => ({
  ...tvView,
  players: tvView.players.map((player) => (player.id === 'kasia' ? { ...player, name, phone } : player)),
});

for (const size of SIZES) {
  for (const { player, phone } of [
    { player: 'a player with a phone', phone: true },
    { player: 'a Phoneless player', phone: false },
  ]) {
    test(
      `the player tab of ${player} looks the same in the Turn and the Reveal at ${size.width}x${size.height}`,
      { tag: '@desktop-only' },
      async ({ party }) => {
        const tv = await party.openTv();
        const tab = tv.getByTestId('player-tab');
        const selection = view({ clock: clockOf('selection', 41_000, 60_000) });
        await showTurn(tv, withActiveName(selection, 'Kasia', phone), size);
        const turn = await tabContentOf(tv);

        for (const name of ['Kasia', 'Wmmmmmmmmm']) {
          for (const { outcome, outcomeText } of [
            { outcome: 'right', outcomeText: 'dobre miejsce' },
            { outcome: 'wrong', outcomeText: 'złe miejsce' },
          ] as const) {
            await showTurn(tv, withActiveName(revealOf({ outcome, answer: null }), name, phone), size);
            await expect(tab.getByTestId('active-player')).toHaveText(name);
            await expect(tab.getByText('Teraz gra')).toBeVisible();
            await expect(tab.getByTestId('reveal-outcome')).toHaveText(outcomeText);
            await expect(tv.getByTestId('host-step')).toHaveCount(0);
            await tv.screenshot({
              path: test.info().outputPath(`tab-${name}-${outcome}-${size.width}x${size.height}.png`),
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
        }
      },
    );
  }
}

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

for (const { kind, tvView, mark } of [
  {
    kind: 'a Dropped card',
    tvView: revealOf({
      outcome: 'wrong',
      answer: { ...TYPED_ANSWER, verdict: 'pending', tokenGranted: false },
      ...LONG_TIMELINE,
    }),
    mark: 'reveal-card-falling',
  },
  {
    kind: 'a Stolen card',
    tvView: revealOf({ outcome: 'wrong', answer: null, stolenBy: 'tomek', ...LONG_TIMELINE }),
    mark: 'reveal-card-flying',
  },
]) {
  test(
    `${kind} shows whole in the rows of the Confirmed selection on a long Timeline`,
    { tag: '@desktop-only' },
    async ({ party }) => {
      const tv = await party.openTv();
      await showTurn(tv, tvView);
      await expect(tv.getByTestId('reveal-timeline').getByTestId(mark)).toContainText(REVEALED_CARD.title);
      await expect(tv.getByTestId('timeline-rows-bar')).toHaveAccessibleName('Widać rzędy 2-3 z 4');
      await tv.screenshot({ path: test.info().outputPath(`long-reveal-${mark}.png`) });
      expect(await isWholeInTimelineWindow(tv, mark)).toBe(true);
      const falls = mark === 'reveal-card-falling';
      await expect(tv.getByTestId('reveal-tag')).toHaveCount(falls ? 1 : 0);

      if (falls) {
        expect(await isWholeInTimelineWindow(tv, 'reveal-tag')).toBe(true);
      }
    },
  );
}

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

for (const size of SIZES) {
  test(
    `the big cards keep their boxes of the Turn in a Reveal with the answer under them at ${size.width}x${size.height}`,
    { tag: '@desktop-only' },
    async ({ party }) => {
      const tv = await party.openTv();
      await showTurn(tv, view({ activeCards: 2, confirmedSelection: 1 }), size);
      await expect(tv.getByTestId('tv-timeline')).toHaveAttribute('data-size', 'big');
      const turnCards = await cardBoxesOf(tv);

      await showTurn(tv, revealOf({ outcome: 'wrong', answer: OPEN_VERDICT, activeCards: 2, position: 1 }), size);
      await expect(tv.getByTestId('verdict-give')).toBeVisible();
      await expect(tv.getByTestId('reveal-timeline')).toHaveAttribute('data-size', 'big');
      expect(await cardBoxesOf(tv)).toEqual(turnCards);
    },
  );
}

for (const { kind, tvView, before } of [
  {
    kind: 'big cards',
    tvView: revealOf({ outcome: 'wrong', answer: OPEN_VERDICT, activeCards: 2, position: 1 }),
    before: 0,
  },
  {
    kind: 'a long Timeline',
    tvView: revealOf({ outcome: 'wrong', answer: OPEN_VERDICT, ...LONG_TIMELINE }),
    before: LONG_TIMELINE.position - 1,
  },
]) {
  test(`the place of a Dropped card closes after its fall on ${kind}`, { tag: '@desktop-only' }, async ({ party }) => {
    const tv = await party.openTv();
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

for (const size of SIZES) {
  for (const cardCount of [9, 18]) {
    test(
      `two host buttons of a row with ${cardCount} cards cover nothing at ${size.width}x${size.height}`,
      { tag: '@desktop-only' },
      async ({ party }) => {
        const tv = await party.openTv();
        const tvView = view({ steal: { ...stealOf([]), thief: null } });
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
      },
    );
  }
}
