// The end screens with made-up views: the TV winner card, record cards and hit list (2 players, a shared place, 8 and
// 20 players, two TV sizes) and the phone hero cards by place. The stream of the screen is replaced by one `view` event, so no game has to be played to the end.
import type { Page } from '@playwright/test';

import { AVATARS } from '../src/shared/avatars';
import type { HostView, PlayerView, PublicPlayer, TableView } from '../src/shared/game';
import { DEFAULT_SETTINGS, MAX_TOKENS, PLAYER_COLORS } from '../src/shared/game';
import { expect, test } from './support';

const NAMES = ['Ola', 'Tomek', 'Marta', 'Kasia', 'Darek', 'Ania', 'Bartek', 'Zosia', 'Piotr', 'Ewa'];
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
    steal: null,
    clock: null,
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
    // Both players are in the hit list with place, cards and "traf. · kradz. · żet."
    await expect(host.getByRole('region', { name: 'Lista przebojów' })).toBeVisible();
    await expect(host.getByRole('img', { name: 'LISTA PRZEBOJÓW' })).toBeVisible();
    const rows = host.getByTestId('end-row');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(1)).toContainText('Tomek');
    await expect(rows.nth(1).getByTestId('end-cards')).toHaveText('10');
    await expect(rows.nth(1)).toContainText('9 · 1 · 4');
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
    kind: 'winner',
    title: 'Wygrywasz!',
    sub: 'Koniec gry · 1. miejsce',
    confetti: 22,
  },
  {
    place: 2,
    mine: 1,
    shared: false,
    kind: 'podium',
    title: '2. miejsce',
    sub: 'jesteś na podium',
    confetti: 14,
  },
  {
    place: 3,
    mine: 2,
    shared: false,
    kind: 'podium',
    title: '3. miejsce',
    sub: 'jesteś na podium',
    confetti: 8,
  },
  {
    place: 8,
    mine: 7,
    shared: false,
    kind: 'other',
    title: '8. miejsce',
    sub: 'Twój wynik',
    confetti: 0,
  },
] as const;

for (const hero of HEROES) {
  for (const width of [320, 393]) {
    test(
      `the phone of place ${hero.place} shows its hero card at ${width} px`,
      { tag: '@phone-only' },
      async ({ party }) => {
        const page = await party.openPhone();
        await page.setViewportSize({ width, height: 760 });
        const players = Array.from({ length: 10 }, (_, i) => player(i, i === hero.mine ? 'me' : `p${i}`));
        const standings = players.map(({ id }, i) => ({
          playerId: id,
          place: hero.shared ? PLACES[i] : i + 1,
        }));
        await streamOnly(page, '**/api/player/events**', {
          phase: 'ended',
          answerMode: 'type',
          me: players[hero.mine],
          players,
          table,
          standings,
        });
        await page.reload();
        await joinWithoutLobby(page);

        await expect(page.getByTestId('phone-end')).toBeVisible();
        await expect(page.getByTestId('phone-end-hero')).toHaveAttribute('data-kind', hero.kind);
        await expect(page.getByTestId('phone-end-title')).toHaveText(hero.title);
        await expect(page.getByTestId('phone-end-hero')).toContainText(hero.sub);
        const confetti = page.getByTestId('phone-end-confetti');
        if (hero.confetti) await expect(confetti).toHaveAttribute('data-count', String(hero.confetti));
        else await expect(confetti).toHaveCount(0);
        await expect(page.getByTestId('phone-end-podium').locator('[data-place]')).toHaveCount(3);
        await expect(page.getByTestId('phone-end-list').locator('li')).toHaveCount(7);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
        ).toBe(true);
      },
    );
  }
}

test(
  'the phone of a shared 1st place says "Wygrywasz!" and shows both players on the podium',
  { tag: '@phone-only' },
  async ({ party }) => {
    const page = await party.openPhone();
    const players = Array.from({ length: 10 }, (_, i) => player(i, i === 1 ? 'me' : `p${i}`));
    const standings = players.map(({ id }, i) => ({
      playerId: id,
      place: PLACES[i],
    }));
    await streamOnly(page, '**/api/player/events**', {
      phase: 'ended',
      answerMode: 'type',
      me: players[1],
      players,
      table,
      standings,
    });
    await page.reload();
    await joinWithoutLobby(page);
    await expect(page.getByTestId('phone-end-title')).toHaveText('Wygrywasz!');
    const places = page.getByTestId('phone-end-podium').locator('[data-place]');
    expect(await places.evaluateAll((all) => all.map((el) => el.getAttribute('data-place')))).toEqual(['1', '1', '3']);
  },
);
