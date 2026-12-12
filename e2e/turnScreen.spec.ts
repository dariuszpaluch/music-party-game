// The TV turn screen with made-up views: the player list in turn order, the progress pills, the steal card and tag, the
// turn without a phone, and a long timeline in two rows at the TV sizes. The stream of the screen is replaced by one `view` event, so no game has to be played.
import type { Page } from '@playwright/test';

import { AVATARS } from '../src/shared/avatars';
import type { ClockView, HostView, PublicCard, PublicPlayer, StealWindow, TableView } from '../src/shared/game';
import { DEFAULT_SETTINGS, PLAYER_COLORS } from '../src/shared/game';
import { expect, test } from './support';

/** Name, cards and tokens of 9 players in seat order; Kasia (the 7th) plays, Ola (the 8th) is next. */
const SEATS = [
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

/**
 * A timeline of `count` cards (years 1970 + 3 per card).
 * @param count - Number of cards.
 */
const cards = (count: number): PublicCard[] =>
  Array.from({ length: count }, (_, i) => ({ title: `Piosenka ${i}`, artist: 'Wykonawca', year: 1970 + i * 3 }));

/**
 * The players of the table; the active one gets `activeCards` cards.
 * @param activeCards - Cards of Kasia.
 * @param activePhone - False when Kasia has no phone (the host plays for her).
 */
const players = (activeCards: number, activePhone = true): PublicPlayer[] =>
  SEATS.map(([name, count, tokens], i) => ({
    id: name.toLowerCase(),
    name,
    color: PLAYER_COLORS[i],
    avatar: AVATARS[i],
    phone: name !== 'Kasia' || activePhone,
    tokens,
    timeline: cards(name === 'Kasia' ? activeCards : count),
    stats: { steals: 0, right: 0 },
  }));

/**
 * A host view of the turn of Kasia.
 * @param options - Cards of Kasia; the gap the phone points at; the steal window (the turn is `stealing` with one);
 * the clock of the step; whether Kasia has a phone.
 */
const view = ({
  activeCards = 3,
  pickedGap = null,
  steal = null,
  clock = null,
  activePhone = true,
}: {
  activeCards?: number;
  pickedGap?: number | null;
  steal?: StealWindow | null;
  clock?: ClockView | null;
  activePhone?: boolean;
}): HostView => {
  const list = players(activeCards, activePhone);
  const table: TableView = {
    paused: false,
    pending: [],
    round: 4,
    target: 10,
    order: list.map(({ id }) => id),
    editions: [],
    turn: {
      playerId: 'kasia',
      step: steal ? 'stealing' : 'guessing',
      gap: steal ? 2 : null,
      pickedGap,
      steal,
      clock,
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
    target: 10,
    settings: DEFAULT_SETTINGS,
    standings: null,
  };
};

/**
 * Opens the TV screen on a made-up view.
 * @param host - Host page.
 * @param hostView - The view.
 * @param size - TV size.
 */
const showTurn = async (host: Page, hostView: HostView, size = { width: 1440, height: 810 }): Promise<void> => {
  await host.setViewportSize(size);
  await host.route('**/api/host/events', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: `event: view\ndata: ${JSON.stringify(hostView)}\n\n`,
    }),
  );
  await host.reload();
  await expect(host.getByTestId('host-game')).toBeVisible();
};

const stealOf = (picks: StealWindow['picks'], picking = false): StealWindow => ({
  remainingMs: 6_000,
  frozen: false,
  durationMs: 10_000,
  picks,
  thief: { playerId: 'tomek', picking },
});

test(
  'the player list shows the turn order, the places and who is next',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const host = await party.openHost();
    await showTurn(host, view({}));
    const rows = host.getByTestId('tv-player');
    await expect(rows).toHaveCount(9);
    await expect(rows.locator('xpath=./div/span[1]')).toHaveText(['1', '2', '3', '4', '5', '6', '7', '8', '9']);
    await expect(rows.nth(0)).toContainText('Tomek');
    await expect(rows.nth(6)).toContainText('Kasia');
    // Places by cards then tokens: Ola 7 cards is 1st, Marta 2nd, Wmmm 3rd, Tomek 4th (same cards, fewer tokens)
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
    // "następny" only on the player after the active one
    await expect(host.getByTestId('tv-next')).toHaveCount(1);
    await expect(rows.nth(7).getByTestId('tv-next')).toHaveText('następny');
    await expect(host.getByTestId('players-goal')).toHaveText('kolejność tur · do wygranej 10');
    // The 9 rows scroll inside the panel, and the active row stays in view
    const list = host.getByRole('list').filter({ has: rows.first() });
    expect(await list.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    await list.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await expect(rows.nth(6)).toBeInViewport();
  },
);

test(
  'a confirmed steal shows its card in the gap and a tag on the thief',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const host = await party.openHost();
    // Kasia's cards: 1970, 1973, 1976; she locked in gap 2, the thief takes gap 1 (between 1970 and 1973)
    await showTurn(host, view({ steal: stealOf([{ playerId: 'tomek', gap: 1 }]) }));
    const card = host.getByTestId('tv-timeline').getByTestId('steal-gap');
    await expect(card).toContainText('Kradzież');
    await expect(card).toContainText('Tomek');
    await expect(card).toContainText('−1 żeton');
    await expect(host.getByTestId('tv-steal-tag')).toHaveText('kradnie 1970–1973');
    await expect(host.getByTestId('tv-player').filter({ hasText: 'Tomek' }).getByTestId('tv-steal-tag')).toBeVisible();
  },
);

test('a thief who is still choosing has no card yet', { tag: '@desktop-only' }, async ({ party }) => {
  const host = await party.openHost();
  await showTurn(host, view({ steal: stealOf([], true) }));
  await expect(host.getByTestId('steal-gap')).toHaveCount(0);
  await expect(host.getByTestId('tv-steal-tag')).toHaveText('kradnie · wybiera lukę…');
});

/**
 * A clock of the turn with `remaining` ms left.
 * @param name - Which clock.
 * @param remaining - Time left in ms.
 * @param duration - Full time in ms.
 */
const clockOf = (name: ClockView['name'], remaining: number, duration: number): ClockView => ({
  name,
  remainingMs: remaining,
  frozen: false,
  durationMs: duration,
});

/**
 * The states of the three progress pills, in order.
 * @param host - Host page.
 */
const pillStates = (host: Page): Promise<(string | null)[]> =>
  host
    .getByTestId('turn-pills')
    .locator('li')
    .evaluateAll((items) => items.map((item) => item.getAttribute('data-state')));

test('the pills show the gap step while the player picks a gap', { tag: '@desktop-only' }, async ({ party }) => {
  const host = await party.openHost();
  await showTurn(host, view({ clock: clockOf('gapPick', 41_000, 60_000) }));
  expect(await pillStates(host)).toEqual(['active', 'waiting', 'waiting']);
  await expect(host.getByTestId('pick-countdown')).toContainText('Wybiera lukę');
  await expect(host.getByTestId('pick-countdown').getByRole('timer')).toHaveAccessibleName('41 s');
  // The state line is for a turn without a phone only
  await expect(host.getByTestId('turn-state')).toHaveCount(0);
  await expect(host.getByTestId('turn-pills').locator('li').first()).toContainText('1 · Luka');
});

test('the pills show the title step and the title call', { tag: '@desktop-only' }, async ({ party }) => {
  const host = await party.openHost();
  await showTurn(host, view({ pickedGap: 1, clock: clockOf('title', 12_000, 20_000) }));
  expect(await pillStates(host)).toEqual(['done', 'active', 'waiting']);
  await expect(host.getByTestId('title-countdown')).toContainText('Wpisuje tytuł…');
  await expect(host.getByTestId('title-countdown').getByRole('timer')).toHaveAccessibleName('12 s');
  // The "?" card stands at the gap the phone points at
  await expect(host.getByTestId('tv-timeline').getByTestId('mystery-card')).toHaveAttribute('data-pointed', 'true');
});

test('the steal window has the call and the ring, but no pills', { tag: '@desktop-only' }, async ({ party }) => {
  const host = await party.openHost();
  await showTurn(host, view({ steal: { ...stealOf([]), thief: null } }));
  await expect(host.getByTestId('steal-countdown')).toContainText('Kradnę!');
  await expect(host.getByTestId('steal-countdown').getByRole('timer')).toBeVisible();
  await expect(host.getByTestId('turn-pills')).toHaveCount(0);
});

test('a thief who picks stops the steal clock', { tag: '@desktop-only' }, async ({ party }) => {
  const host = await party.openHost();
  await showTurn(host, view({ steal: stealOf([], true), clock: clockOf('thiefPick', 8_000, 10_000) }));
  await expect(host.getByTestId('thief-countdown')).toContainText('Czas stoi…');
  await expect(host.getByTestId('steal-stands')).toHaveText('zegar kradzieży stoi · zostało 6 s');
  await expect(host.getByTestId('thief-countdown').getByRole('timer')).toHaveAccessibleName('8 s');
  await expect(host.getByTestId('turn-pills')).toHaveCount(0);
  await expect(host.getByTestId('steal-countdown')).toHaveCount(0);
});

test(
  'a turn without a phone shows the step tile, the chip and slots of 68 px',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const host = await party.openHost();
    await showTurn(host, view({ activePhone: false, clock: clockOf('gapPick', 41_000, 60_000) }));
    await expect(host.getByTestId('host-plays-for')).toHaveText('host gra za Kasia');
    await expect(host.getByTestId('host-step')).toHaveText('Krok 1 z 4 · miejsce');
    await expect(host.getByTestId('turn-state')).toHaveText('Host klika za Kasia · wskaż lukę');
    // The clock stays live on the tile
    await expect(host.getByTestId('pick-seconds')).toHaveText('41');
    // No pills while the tile shows the step; the "?" card is the picked slot, not a card
    await expect(host.getByTestId('turn-pills')).toHaveCount(0);
    await expect(host.getByTestId('mystery-card')).toHaveCount(0);
    await expect(host.getByTestId('host-gap-0')).toHaveText('Tutaj');
    expect((await host.getByTestId('host-gap-0').boundingBox())?.width).toBe(68);
    await host.getByTestId('host-gap-2').click();
    await expect(host.getByTestId('host-gap-2')).toHaveAttribute('aria-pressed', 'true');
    await expect(host.getByTestId('host-gap-2')).toContainText('Kasia');
    await expect(host.getByTestId('host-place-confirm')).toBeEnabled();
  },
);

test(
  'the title step without a phone shows the next step and the live clock',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const host = await party.openHost();
    await showTurn(host, view({ activePhone: false, pickedGap: 1, clock: clockOf('title', 12_000, 20_000) }));
    await expect(host.getByTestId('host-step')).toHaveText('Krok 2 z 4 · tytuł');
    await expect(host.getByTestId('title-seconds')).toHaveText('12');
    await expect(host.getByTestId('host-gap-1')).toHaveAttribute('aria-pressed', 'true');
    await expect(host.getByTestId('host-play')).toContainText('Po 20 s luka zostaje zablokowana bez odpowiedzi.');
  },
);

/** Rows, scrolling and bounds of the TV timeline, read in the page. */
const timelineLayoutOf = (host: Page) =>
  host.evaluate(() => {
    const box = document.querySelector('[data-testid="tv-timeline"]');
    const items = [
      ...(box?.querySelectorAll('[data-testid="tv-card"], [data-testid="mystery-card"], [data-testid="steal-gap"]') ??
        []),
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
  });

const SIZES = [
  { width: 1920, height: 1080 },
  { width: 1440, height: 810 },
  { width: 1280, height: 720 },
];

for (const size of SIZES) {
  for (const [label, hostView] of [
    ['15 cards and the "?" card', view({ activeCards: 15, pickedGap: 7 })],
    [
      '14 cards, the "?" card and a steal card',
      view({ activeCards: 14, steal: stealOf([{ playerId: 'tomek', gap: 5 }]) }),
    ],
  ] as const) {
    test(
      `the timeline with ${label} fits two rows at ${size.width}x${size.height}`,
      { tag: '@desktop-only' },
      async ({ party }) => {
        const host = await party.openHost();
        await showTurn(host, hostView, size);
        const timeline = host.getByTestId('tv-timeline');
        await expect(timeline.getByTestId('tv-card')).toHaveCount(hostView.table?.turn.steal ? 14 : 15);
        const layout = await timelineLayoutOf(host);
        await host.screenshot({ path: test.info().outputPath(`turn-${size.width}x${size.height}.png`) });
        expect(layout).toEqual({ rows: 2, timelineScrolls: false, pageScrolls: false, inside: true, onScreen: true });
      },
    );
  }
}

for (const size of SIZES) {
  test(
    `a turn without a phone and 15 cards keeps the board still at ${size.width}x${size.height}`,
    { tag: '@desktop-only' },
    async ({ party }) => {
      const host = await party.openHost();
      await showTurn(host, view({ activeCards: 15, activePhone: false, pickedGap: 7 }), size);
      await expect(host.getByTestId('host-gap-7')).toHaveAttribute('aria-pressed', 'true');
      await host.screenshot({ path: test.info().outputPath(`host-turn-${size.width}x${size.height}.png`) });
      expect(await timelineLayoutOf(host)).toEqual({
        rows: 2,
        timelineScrolls: false,
        pageScrolls: false,
        inside: true,
        onScreen: true,
      });
      const panel = await host.getByTestId('host-play').boundingBox();
      expect(panel && panel.y + panel.height <= size.height, 'the panel is on screen').toBe(true);
      expect(await host.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(true);
    },
  );
}
