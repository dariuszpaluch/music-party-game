import type { Locator, Page } from '@playwright/test';

import { AVATARS } from '../src/shared/avatars';
import type { TvView, PlayerView, PlayerWithSpends, TableView } from '../src/shared/game';
import { DEFAULT_SETTINGS, MAX_TOKENS, PLAYER_COLORS } from '../src/shared/game';
import { expect, test } from './support';

const NAMES = ['Ola', 'Tomek', 'Marta', 'Kasia', 'Darek', 'Małgorzata', 'Bartek', 'Zosia', 'Piotr', 'Ewa'];
const CARDS = [10, 10, 8, 7, 6, 5, 4, 3, 2, 2];

const player = (index: number, id = `p${index}`): PlayerWithSpends => ({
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
  canSkipSong: false,
  canTrade: false,
  canSteal: false,
});

const table: TableView = {
  paused: false,
  turnSkip: [],
  round: 9,
  target: 10,
  order: [],
  collections: [],
  turn: {
    playerId: 'p0',
    cardKey: 'card-1',
    step: 'revealed',
    position: 1,
    confirmedSelection: null,
    selection: null,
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

const PLACES = CARDS.map((_, i) => (i === 1 ? 1 : i + 1));

const streamOnly = (page: Page, url: string, view: TvView | PlayerView): Promise<unknown> =>
  page.route(url, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: `event: view\ndata: ${JSON.stringify(view)}\n\n`,
    }),
  );

const joinWithoutLobby = async (phone: Page): Promise<void> => {
  await phone.getByTestId('name-input').fill('Jan');
  await phone.getByTestId('join-button').click();
};

const tvEnded = (count: number, places: number[] = PLACES, name?: string): TvView => ({
  phase: 'ended',
  undo: null,
  players: Array.from({ length: count }, (_, i) => ({ ...player(i), away: false, ...(i === 0 && name && { name }) })),
  table,
  turnId: null,
  problem: null,
  songDurationMs: null,
  revealedSpotifyId: null,
  target: 10,
  settings: DEFAULT_SETTINGS,
  standings: Array.from({ length: count }, (_, i) => ({
    playerId: `p${i}`,
    place: places[i] ?? i + 1,
  })),
  next: null,
});

const TV_SIZES = [
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
];

const expectFitsScreen = async (tv: Page): Promise<void> => {
  expect(await tv.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight)).toBe(true);
  await expect(tv.getByTestId('ranking-end-game')).toBeInViewport();
  const outside = await tv.evaluate(() =>
    [...document.querySelectorAll('[data-testid="end-winner"] *, [data-testid="end-runner"] *')]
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
    const tv = await party.openTv();
    await tv.setViewportSize(size);
    await streamOnly(tv, '**/api/host/events', tvEnded(2, [1, 2]));
    await tv.reload();

    await expect(tv.getByTestId('tv-end')).toBeVisible();
    await expect(tv.getByTestId('end-winner-name')).toHaveText('OLA');
    await expect(tv.getByTestId('end-winner')).toContainText('Złota płyta');
    await expect(tv.getByTestId('end-winner')).toContainText('wygrywa · 10 kart · 9 trafień · 0 kradzieży');
    const runners = tv.getByTestId('end-runner');
    await expect(runners).toHaveCount(1);
    await expect(runners).toHaveAttribute('data-medal', 'silver');
    await expect(runners).toContainText('Srebrna płyta');
    await expect(runners).toContainText('Tomek');
    await expect(runners).toContainText('10 kart');
    await expect(tv.getByRole('region', { name: 'Lista przebojów' })).toBeVisible();
    await expect(tv.getByRole('img', { name: 'LISTA PRZEBOJÓW' })).toBeVisible();
    const rows = tv.getByTestId('end-row');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(1)).toContainText('Tomek');
    await expect(rows.nth(1).getByTestId('end-cards')).toHaveText('10');
    await expect(tv.getByTestId('end-chart')).toContainText(/Trafione\s*Kradzieże\s*Żetony/);
    await expect(rows.nth(1).getByTestId('end-right')).toHaveText('9');
    await expect(rows.nth(1).getByTestId('end-steals')).toHaveText('1');
    await expect(rows.nth(1).getByTestId('end-tokens')).toHaveText('4');

    const right = async (target: Locator): Promise<number> => {
      const box = await target.boundingBox();

      return box ? box.x + box.width : Number.NaN;
    };

    expect(await right(rows.nth(1).getByTestId('end-tokens'))).toBeLessThanOrEqual(await right(rows.nth(1)));
    expect(await right(tv.getByTestId('end-chart').getByText('Żetony'))).toBeLessThanOrEqual(await right(rows.nth(1)));
    await expect(rows.first().getByTestId('end-bars').locator('> span')).toHaveCount(10);
    await expect(tv.getByTestId('end-last-song')).toHaveText('Ostatnia piosenka: Lady Pank · Mniej niż zero (1983)');
    await expectFitsScreen(tv);
  });

  test(
    `the TV end screen keeps the real places with a shared 1st place at ${at}`,
    { tag: '@desktop-only' },
    async ({ party }) => {
      const tv = await party.openTv();
      await tv.setViewportSize(size);
      await streamOnly(tv, '**/api/host/events', tvEnded(3, [1, 1, 3]));
      await tv.reload();

      await expect(tv.getByTestId('tv-end')).toBeVisible();
      await expect(tv.getByTestId('end-winner')).toHaveAttribute('data-place', '1');
      const runners = tv.getByTestId('end-runner');
      expect(await runners.evaluateAll((all) => all.map((el) => el.getAttribute('data-medal')))).toEqual([
        'gold',
        'bronze',
      ]);
      expect(await runners.evaluateAll((all) => all.map((el) => el.getAttribute('data-place')))).toEqual(['1', '3']);
      await expect(runners.first()).toContainText('Złota płyta');
      await expect(runners.last()).toContainText('Brązowa płyta');
      const rows = tv.getByTestId('end-row');
      expect(await rows.evaluateAll((all) => all.map((el) => el.getAttribute('data-place')))).toEqual(['1', '1', '3']);
      await expectFitsScreen(tv);
    },
  );

  test(`the TV hit list of 8 players fits ${at} and scrolls with 20`, { tag: '@desktop-only' }, async ({ party }) => {
    const tv = await party.openTv();
    await tv.setViewportSize(size);
    await streamOnly(tv, '**/api/host/events', tvEnded(8));
    await tv.reload();

    await expect(tv.getByTestId('end-row')).toHaveCount(8);
    const rows = tv.getByTestId('end-row');
    await expect(rows.nth(3)).toHaveAttribute('data-place', '4');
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
    const chart = (await tv.getByTestId('end-chart').boundingBox())!;
    expect(chart.y + chart.height).toBeLessThanOrEqual(size.height);
    expect(chart.x + chart.width).toBeLessThanOrEqual(size.width);
    const lastRow = (await rows.last().boundingBox())!;
    expect(lastRow.y + lastRow.height).toBeLessThanOrEqual(chart.y + chart.height);
    const cut = await rows.evaluateAll((all) =>
      all.flatMap((row) =>
        [...row.querySelectorAll('span')]
          .filter((el) => el.getBoundingClientRect().right > row.getBoundingClientRect().right + 1)
          .map((el) => el.textContent),
      ),
    );
    expect(cut).toEqual([]);
    const longName = rows.nth(5).getByText('Małgorzata', { exact: true });
    expect(await longName.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    const chartBox = tv.getByTestId('end-chart');
    const sign = (await chartBox.getByRole('img', { name: 'LISTA PRZEBOJÓW' }).boundingBox())!;
    const head = (await chartBox.getByText('Oś czasu', { exact: true }).boundingBox())!;
    expect(sign.y + sign.height).toBeLessThanOrEqual(head.y);
    await expectFitsScreen(tv);

    await streamOnly(tv, '**/api/host/events', tvEnded(20));
    await tv.reload();
    const list = tv.getByTestId('end-list');
    await expect(tv.getByTestId('end-row')).toHaveCount(20);
    expect(await list.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    await tv.getByTestId('end-row').last().scrollIntoViewIfNeeded();
    await expect(tv.getByTestId('end-row').last()).toBeInViewport();
    await expectFitsScreen(tv);
  });
}

test('a long winner name fits its neon sign', { tag: '@desktop-only' }, async ({ party }) => {
  const tv = await party.openTv();
  await tv.setViewportSize({ width: 1280, height: 720 });
  await streamOnly(tv, '**/api/host/events', tvEnded(3, [1, 2, 3], 'Małgorzata-Źdźbło'));
  await tv.reload();

  const sign = tv.getByTestId('end-winner-name').getByRole('img', { name: 'MAŁGORZATA-ŹDŹBŁO' });
  await expect(sign).toBeVisible();
  await expect(tv.getByTestId('end-winner-name')).toHaveText('MAŁGORZATA-ŹDŹBŁO');
  const card = (await tv.getByTestId('end-winner').boundingBox())!;
  const box = (await sign.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(card.x);
  expect(box.x + box.width).toBeLessThanOrEqual(card.x + card.width);
  expect(box.height).toBeLessThan(80);
  await expectFitsScreen(tv);
});

test('the TV end screen shows everything at once with reduced motion', { tag: '@desktop-only' }, async ({ party }) => {
  const tv = await party.openTv();
  await tv.emulateMedia({ reducedMotion: 'reduce' });
  await streamOnly(tv, '**/api/host/events', tvEnded(4));
  await tv.reload();
  await expect(tv.getByTestId('end-runner')).toHaveCount(2);
  const animated = await tv.evaluate(
    () =>
      [
        ...document.querySelectorAll(
          '[data-testid="end-winner"] *, [data-testid="end-runner"], [data-testid="end-runner"] *, [data-testid="end-row"], [data-testid="end-row"] *',
        ),
      ].filter((el) => getComputedStyle(el).animationName !== 'none').length,
  );
  expect(animated).toBe(0);
});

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

const openEnded = async (page: Page, mine: number, places: number[]): Promise<void> => {
  const players = Array.from({ length: 10 }, (_, i) => player(i, i === mine ? 'me' : `p${i}`));
  await streamOnly(page, '**/api/player/events**', {
    phase: 'ended',
    answerMode: 'type',
    answerMs: 20_000,
    me: players[mine],
    players,
    table,
    standings: players.map(({ id }, i) => ({ playerId: id, place: places[i] ?? i + 1 })),
    selection: null,
    phoneHost: null,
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

        if (hero.notes) {
          await expect(notes).toHaveAttribute('data-count', String(hero.notes));
        } else {
          await expect(notes).toHaveCount(0);
        }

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
