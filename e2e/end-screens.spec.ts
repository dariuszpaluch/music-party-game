// The end screens with made-up views: the TV winner card, record cards and hit list (2 players, a shared place, 8 and
// 20 players, two TV sizes) and the phone hero cards by place. The stream of the screen is replaced by one `view` event, so no game has to be played to the end.
import type { Locator, Page } from '@playwright/test';

import { AVATARS } from '../src/shared/avatars';
import type { HostView, PlayerView, PublicPlayer, TableView } from '../src/shared/game';
import { DEFAULT_SETTINGS, MAX_TOKENS, PLAYER_COLORS } from '../src/shared/game';
import { expect, test } from './support';

const NAMES = ['Ola', 'Tomek', 'Marta', 'Kasia', 'Darek', 'Małgorzata', 'Bartek', 'Zosia', 'Piotr', 'Ewa'];
/** Cards per player; the first two are tied on cards and tokens (shared 1st place), the next one is 3rd. */
const CARDS = [10, 10, 8, 7, 6, 5, 4, 3, 2, 2];

/**
 * A player with `cards` cards on the timeline (years 1970 + 3 per card, so every last digit shows).
 * @param index - Position in `NAMES`.
 * @param id - Player id; the test's own seat has the id of the real phone.
 */
const player = (index: number, id = `p${index}`): PublicPlayer => ({
  id,
  name: NAMES[index] ?? `Gracz${index}`,
  color: PLAYER_COLORS[index % PLAYER_COLORS.length],
  avatar: AVATARS[index % AVATARS.length],
  phone: true,
  tokens: MAX_TOKENS - (index % 3),
  timeline: Array.from({ length: CARDS[index] ?? 3 }, (_, i) => ({
    title: 't',
    artist: 'a',
    year: 1970 + i * 3,
  })),
  stats: { steals: index % 3, right: (CARDS[index] ?? 3) - 1 },
});

const table: TableView = {
  paused: false,
  pending: [],
  round: 9,
  target: 10,
  order: [],
  editions: [],
  turn: {
    playerId: 'p0',
    step: 'revealed',
    gap: 1,
    pickedGap: null,
    selectedGap: null,
    steal: null,
    clock: null,
    ask: null,
    reveal: {
      turnId: 'x',
      card: { title: 'Mniej niż zero', artist: 'Lady Pank', year: 1983 },
      cover: null,
      outcome: 'right',
      answer: null,
      steals: [],
      stolenBy: null,
    },
  },
  trade: null,
  lastRound: false,
  tieBreak: null,
};

/** The places of `CARDS`: 1, 1, 3, 4, 5, ... */
const PLACES = CARDS.map((_, i) => (i === 1 ? 1 : i + 1));

/**
 * Replaces an event stream with one `view` event.
 * @param page - The page.
 * @param url - Glob of the stream URL.
 * @param view - The view to send.
 */
const streamOnly = (page: Page, url: string, view: HostView | PlayerView): Promise<unknown> =>
  page.route(url, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: `event: view\ndata: ${JSON.stringify(view)}\n\n`,
    }),
  );

/**
 * Joins with a real seat. The stream is made up, so the screen after the join is the one of the view.
 * @param phone - Phone page on the join form.
 */
const joinWithoutLobby = async (phone: Page): Promise<void> => {
  await phone.getByTestId('name-input').fill('Jan');
  await phone.getByTestId('join-button').click();
};

/**
 * The host view of an ended game.
 * @param count - Number of players.
 * @param places - The real place of each player in ranking order (default: the places of `CARDS`, 1, 1, 3, ...).
 * @param name - Replaces the name of the first player (the winner).
 */
const hostEnded = (count: number, places: number[] = PLACES, name?: string): HostView => ({
  phase: 'ended',
  undo: null,
  players: Array.from({ length: count }, (_, i) => ({ ...player(i), ...(i === 0 && name && { name }) })),
  table,
  turnId: null,
  problem: null,
  songDurationMs: null,
  target: 10,
  settings: DEFAULT_SETTINGS,
  standings: Array.from({ length: count }, (_, i) => ({
    playerId: `p${i}`,
    place: places[i] ?? i + 1,
  })),
});

const TV_SIZES = [
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
];

/**
 * Checks that every visible part of the TV end screen is inside the window (no page scroll, nothing cut off), and
 * that the footer button can be reached.
 * @param host - The TV page.
 */
const expectFitsScreen = async (host: Page): Promise<void> => {
  expect(await host.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight)).toBe(true);
  await expect(host.getByTestId('play-again')).toBeInViewport();
  const outside = await host.evaluate(() =>
    [...document.querySelectorAll('[data-testid="end-winner"] *, [data-testid="end-runner"] *')]
      // The floating notes rise out of the card on purpose
      .filter((el) => !el.closest('[data-testid="end-notes"]'))
      .filter((el) => {
        const box = el.getBoundingClientRect();
        const card = el.closest('[data-testid="end-winner"], [data-testid="end-runner"]')!.getBoundingClientRect();
        return (
          box.width > 0 && (box.left < card.left - 1 || box.right > card.right + 1 || box.bottom > card.bottom + 1)
        );
      })
      .map((el) => el.tagName),
  );
  expect(outside).toEqual([]);
};

for (const size of TV_SIZES) {
  const at = `${size.width}x${size.height}`;

  test(`the TV end screen of 2 players has one small card at ${at}`, { tag: '@desktop-only' }, async ({ party }) => {
    const host = await party.openHost();
    await host.setViewportSize(size);
    await streamOnly(host, '**/api/host/events', hostEnded(2, [1, 2]));
    await host.reload();

    await expect(host.getByTestId('host-end')).toBeVisible();
    await expect(host.getByTestId('end-winner-name')).toHaveText('OLA');
    await expect(host.getByTestId('end-winner')).toContainText('Złota płyta');
    await expect(host.getByTestId('end-winner')).toContainText('wygrywa · 10 kart · 9 trafień · 0 kradzieży');
    // One small card (row 2, silver), as wide as the whole column
    const runners = host.getByTestId('end-runner');
    await expect(runners).toHaveCount(1);
    await expect(runners).toHaveAttribute('data-medal', 'silver');
    await expect(runners).toContainText('Srebrna płyta');
    await expect(runners).toContainText('Tomek');
    await expect(runners).toContainText('10 kart');
    // Both players are in the hit list with place, cards, right guesses, steals and tokens
    await expect(host.getByRole('region', { name: 'Lista przebojów' })).toBeVisible();
    await expect(host.getByRole('img', { name: 'LISTA PRZEBOJÓW' })).toBeVisible();
    const rows = host.getByTestId('end-row');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(1)).toContainText('Tomek');
    await expect(rows.nth(1).getByTestId('end-cards')).toHaveText('10');
    await expect(host.getByTestId('end-chart')).toContainText(/Trafione\s*Kradzieże\s*Żetony/);
    await expect(rows.nth(1).getByTestId('end-right')).toHaveText('9');
    await expect(rows.nth(1).getByTestId('end-steals')).toHaveText('1');
    await expect(rows.nth(1).getByTestId('end-tokens')).toHaveText('4');
    // The last column stays inside the row, and its head fits its column
    const right = async (target: Locator): Promise<number> => {
      const box = await target.boundingBox();
      return box ? box.x + box.width : Number.NaN;
    };
    expect(await right(rows.nth(1).getByTestId('end-tokens'))).toBeLessThanOrEqual(await right(rows.nth(1)));
    expect(await right(host.getByTestId('end-chart').getByText('Żetony'))).toBeLessThanOrEqual(
      await right(rows.nth(1)),
    );
    await expect(rows.first().getByTestId('end-bars').locator('> span')).toHaveCount(10);
    await expect(host.getByTestId('end-last-song')).toHaveText('Ostatnia piosenka: Lady Pank · Mniej niż zero (1983)');
    await expectFitsScreen(host);
  });

  test(
    `the TV end screen keeps the real places with a shared 1st place at ${at}`,
    { tag: '@desktop-only' },
    async ({ party }) => {
      const host = await party.openHost();
      await host.setViewportSize(size);
      await streamOnly(host, '**/api/host/events', hostEnded(3, [1, 1, 3]));
      await host.reload();

      await expect(host.getByTestId('host-end')).toBeVisible();
      // Records follow the real place: 1, 1, 3 gives gold (winner), gold, bronze
      await expect(host.getByTestId('end-winner')).toHaveAttribute('data-place', '1');
      const runners = host.getByTestId('end-runner');
      expect(await runners.evaluateAll((all) => all.map((el) => el.getAttribute('data-medal')))).toEqual([
        'gold',
        'bronze',
      ]);
      expect(await runners.evaluateAll((all) => all.map((el) => el.getAttribute('data-place')))).toEqual(['1', '3']);
      await expect(runners.first()).toContainText('Złota płyta');
      await expect(runners.last()).toContainText('Brązowa płyta');
      const rows = host.getByTestId('end-row');
      expect(await rows.evaluateAll((all) => all.map((el) => el.getAttribute('data-place')))).toEqual(['1', '1', '3']);
      await expectFitsScreen(host);
    },
  );

  test(`the TV hit list of 8 players fits ${at} and scrolls with 20`, { tag: '@desktop-only' }, async ({ party }) => {
    const host = await party.openHost();
    await host.setViewportSize(size);
    await streamOnly(host, '**/api/host/events', hostEnded(8));
    await host.reload();

    await expect(host.getByTestId('end-row')).toHaveCount(8);
    const rows = host.getByTestId('end-row');
    await expect(rows.nth(3)).toHaveAttribute('data-place', '4');
    // One bar per card, coloured by its year (1970, 1973, ...) and taller for newer songs
    const bars = rows.nth(3).getByTestId('end-bars').locator('> span');
    await expect(bars).toHaveCount(7);
    const looks = await bars.evaluateAll((all) =>
      all.map((el) => ({
        color: getComputedStyle(el.firstElementChild!).backgroundColor,
        height: el.getBoundingClientRect().height,
      })),
    );
    expect(new Set(looks.map(({ color }) => color)).size).toBe(7);
    expect(looks[6]!.height).toBeGreaterThan(looks[0]!.height);
    // The rows stay inside the list and the hit list stays inside the page
    const chart = (await host.getByTestId('end-chart').boundingBox())!;
    expect(chart.y + chart.height).toBeLessThanOrEqual(size.height);
    expect(chart.x + chart.width).toBeLessThanOrEqual(size.width);
    const lastRow = (await rows.last().boundingBox())!;
    expect(lastRow.y + lastRow.height).toBeLessThanOrEqual(chart.y + chart.height);
    // Names and numbers of a row are not cut off by the next column
    const cut = await rows.evaluateAll((all) =>
      all.flatMap((row) =>
        [...row.querySelectorAll('span')]
          .filter((el) => el.getBoundingClientRect().right > row.getBoundingClientRect().right + 1)
          .map((el) => el.textContent),
      ),
    );
    expect(cut).toEqual([]);
    // A long first name is whole, with no "…"
    const longName = rows.nth(5).getByText('Małgorzata', { exact: true });
    expect(await longName.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    // The sign has its own line above the heads, so it never runs into "Oś czasu"
    const chartBox = host.getByTestId('end-chart');
    const sign = (await chartBox.getByRole('img', { name: 'LISTA PRZEBOJÓW' }).boundingBox())!;
    const head = (await chartBox.getByText('Oś czasu', { exact: true }).boundingBox())!;
    expect(sign.y + sign.height).toBeLessThanOrEqual(head.y);
    await expectFitsScreen(host);

    // 20 players do not fit: the list scrolls inside, the page does not, and the last player can be reached
    await streamOnly(host, '**/api/host/events', hostEnded(20));
    await host.reload();
    const list = host.getByTestId('end-list');
    await expect(host.getByTestId('end-row')).toHaveCount(20);
    expect(await list.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    await host.getByTestId('end-row').last().scrollIntoViewIfNeeded();
    await expect(host.getByTestId('end-row').last()).toBeInViewport();
    await expectFitsScreen(host);
  });
}

test('a long winner name fits its neon sign', { tag: '@desktop-only' }, async ({ party }) => {
  const host = await party.openHost();
  await host.setViewportSize({ width: 1280, height: 720 });
  await streamOnly(host, '**/api/host/events', hostEnded(3, [1, 2, 3], 'Małgorzata-Źdźbło'));
  await host.reload();

  const sign = host.getByTestId('end-winner-name').getByRole('img', { name: 'MAŁGORZATA-ŹDŹBŁO' });
  await expect(sign).toBeVisible();
  await expect(host.getByTestId('end-winner-name')).toHaveText('MAŁGORZATA-ŹDŹBŁO');
  const card = (await host.getByTestId('end-winner').boundingBox())!;
  const box = (await sign.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(card.x);
  expect(box.x + box.width).toBeLessThanOrEqual(card.x + card.width);
  // The sign never wraps
  expect(box.height).toBeLessThan(80);
  await expectFitsScreen(host);
});

test('the TV end screen shows everything at once with reduced motion', { tag: '@desktop-only' }, async ({ party }) => {
  const host = await party.openHost();
  await host.emulateMedia({ reducedMotion: 'reduce' });
  await streamOnly(host, '**/api/host/events', hostEnded(4));
  await host.reload();
  await expect(host.getByTestId('end-runner')).toHaveCount(2);
  const animated = await host.evaluate(
    () =>
      [
        ...document.querySelectorAll(
          '[data-testid="end-winner"] *, [data-testid="end-runner"], [data-testid="end-runner"] *, [data-testid="end-row"], [data-testid="end-row"] *',
        ),
      ].filter((el) => getComputedStyle(el).animationName !== 'none').length,
  );
  expect(animated).toBe(0);
});

/** Who holds the phone (an index of `NAMES`), the places of the ranking and what the hero card must show. */
const HEROES = [
  {
    place: 1,
    mine: 0,
    shared: true,
    medal: 'gold',
    tag: 'Złota płyta',
    title: 'Wygrywasz!',
    sub: 'Koniec gry · 1. miejsce',
    notes: 18,
  },
  {
    place: 2,
    mine: 1,
    shared: false,
    medal: 'silver',
    tag: 'Srebrna płyta',
    title: '2. miejsce',
    sub: 'jesteś w top 3',
    notes: 11,
  },
  {
    place: 3,
    mine: 2,
    shared: false,
    medal: 'bronze',
    tag: 'Brązowa płyta',
    title: '3. miejsce',
    sub: 'jesteś w top 3',
    notes: 6,
  },
  {
    place: 5,
    mine: 4,
    shared: false,
    medal: 'none',
    tag: 'Twoja płyta',
    title: '5. miejsce',
    sub: 'Twój wynik',
    notes: 0,
  },
  {
    place: 8,
    mine: 7,
    shared: false,
    medal: 'none',
    tag: 'Twoja płyta',
    title: '8. miejsce',
    sub: 'Twój wynik',
    notes: 0,
  },
] as const;

/**
 * Opens the phone of one player on an ended game with 10 players.
 * @param page - Phone page on the join form.
 * @param mine - Index of the player who holds the phone.
 * @param places - The real place of each player in ranking order.
 */
const openEnded = async (page: Page, mine: number, places: number[]): Promise<void> => {
  const players = Array.from({ length: 10 }, (_, i) => player(i, i === mine ? 'me' : `p${i}`));
  await streamOnly(page, '**/api/player/events**', {
    phase: 'ended',
    answerMode: 'type',
    titleMs: 20_000,
    me: players[mine],
    players,
    table,
    standings: players.map(({ id }, i) => ({ playerId: id, place: places[i] ?? i + 1 })),
    selectedGap: null,
  });
  await page.reload();
  await joinWithoutLobby(page);
  await expect(page.getByTestId('phone-end')).toBeVisible();
};

for (const hero of HEROES) {
  for (const size of [
    { width: 320, height: 568 },
    { width: 393, height: 852 },
  ]) {
    test(
      `the phone of place ${hero.place} shows its record at ${size.width} px`,
      { tag: '@phone-only' },
      async ({ party }) => {
        const page = await party.openPhone();
        await page.setViewportSize(size);
        await openEnded(page, hero.mine, hero.shared ? PLACES : []);

        const card = page.getByTestId('phone-end-hero');
        await expect(card).toHaveAttribute('data-medal', hero.medal);
        await expect(page.getByTestId('phone-end-tag')).toHaveText(hero.tag);
        await expect(page.getByTestId('phone-end-title')).toHaveText(hero.title);
        await expect(card).toContainText(hero.sub);
        const notes = page.getByTestId('phone-end-notes');
        if (hero.notes) await expect(notes).toHaveAttribute('data-count', String(hero.notes));
        else await expect(notes).toHaveCount(0);
        // Every player is in the hit list, the chip of the top 3 is a medal colour and the rest is grey
        const items = page.getByTestId('phone-end-list').locator('li');
        await expect(items).toHaveCount(10);
        await expect(items.first().getByTestId('phone-end-place')).toHaveText('1');
        const chip = (i: number): Promise<string> =>
          items
            .nth(i)
            .getByTestId('phone-end-place')
            .evaluate((el) => getComputedStyle(el).backgroundColor);
        expect(new Set([await chip(3), await chip(9)]).size).toBe(1);
        expect(new Set([await chip(0), await chip(2), await chip(3)]).size).toBeGreaterThan(1);
        await expect(items.nth(hero.mine)).toContainText('(Ty)');
        // Nothing sticks out sideways: the page, the card and its parts stay inside the screen, the title is one line
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
        ).toBe(true);
        const box = (await card.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(size.width);
        const title = (await page.getByTestId('phone-end-title').boundingBox())!;
        expect(title.height).toBeLessThan(50);
        expect(title.x + title.width).toBeLessThanOrEqual(box.x + box.width);
        const tag = (await page.getByTestId('phone-end-tag').boundingBox())!;
        expect(tag.x + tag.width).toBeLessThanOrEqual(box.x + box.width);
        // The hit list scrolls inside itself when it is longer than its box
        const list = page.getByTestId('phone-end-list');
        expect(await list.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
        await items.last().scrollIntoViewIfNeeded();
        await expect(items.last()).toBeInViewport();
      },
    );
  }
}

test(
  'the phone of a shared 1st place says "Wygrywasz!" with the gold record and lists both at place 1',
  { tag: '@phone-only' },
  async ({ party }) => {
    const page = await party.openPhone();
    await openEnded(page, 1, PLACES);
    await expect(page.getByTestId('phone-end-title')).toHaveText('Wygrywasz!');
    await expect(page.getByTestId('phone-end-tag')).toHaveText('Złota płyta');
    await expect(page.getByTestId('phone-end-notes')).toHaveAttribute('data-count', '18');
    const items = page.getByTestId('phone-end-list').locator('li');
    expect(await items.evaluateAll((all) => all.slice(0, 3).map((el) => el.getAttribute('data-place')))).toEqual([
      '1',
      '1',
      '3',
    ]);
  },
);

test('the phone shows the end screen lit and still with reduced motion', { tag: '@phone-only' }, async ({ party }) => {
  const page = await party.openPhone();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openEnded(page, 0, []);
  // The notes stay invisible (opacity 0) and do not move
  const pieces = page.getByTestId('phone-end-notes').locator('i');
  expect(await pieces.evaluateAll((all) => all.map((el) => getComputedStyle(el).opacity))).toEqual(Array(18).fill('0'));
  const animated = await page.evaluate(
    () =>
      [...document.querySelectorAll('[data-testid="phone-end"] *')].filter(
        (el) => getComputedStyle(el).animationName !== 'none' && !el.closest('svg'),
      ).length,
  );
  expect(animated).toBe(0);
});
