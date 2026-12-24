import type { Locator, Page } from '@playwright/test';

import type { Lang } from '../src/frontend/shared/i18n';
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
  songPlayId: null,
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

const sizeName = ({ width, height }: { width: number; height: number }) => `${width}x${height}`;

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

const right = async (target: Locator): Promise<number> => {
  const box = await target.boundingBox();

  return box ? box.x + box.width : Number.NaN;
};

test(
  'the TV end screen has one small card for 2 players and two for 3, and fits each size',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();

    for (const size of TV_SIZES) {
      await tv.setViewportSize(size);

      await test.step(`2 players at ${sizeName(size)}`, async () => {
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

        expect(await right(rows.nth(1).getByTestId('end-tokens'))).toBeLessThanOrEqual(await right(rows.nth(1)));
        expect(await right(tv.getByTestId('end-chart').getByText('Żetony'))).toBeLessThanOrEqual(
          await right(rows.nth(1)),
        );
        await expect(rows.first().getByTestId('end-bars').locator('> span')).toHaveCount(10);
        await expect(tv.getByTestId('end-last-song')).toHaveText(
          'Ostatnia piosenka: Lady Pank · Mniej niż zero (1983)',
        );
        await expectFitsScreen(tv);
      });

      await test.step(`3 players with a shared 1st place at ${sizeName(size)}`, async () => {
        await streamOnly(tv, '**/api/host/events', tvEnded(3, [1, 1, 3]));
        await tv.reload();

        await expect(tv.getByTestId('end-row')).toHaveCount(3);
        await expect(tv.getByTestId('end-runner')).toHaveCount(2);
        await expectFitsScreen(tv);
      });
    }
  },
);

test('the TV hit list of 8 players fits each size and scrolls with 20', { tag: '@desktop-only' }, async ({ party }) => {
  const tv = await party.openTv();

  for (const size of TV_SIZES) {
    await tv.setViewportSize(size);

    await test.step(`8 players at ${sizeName(size)}`, async () => {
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
    });

    await test.step(`20 players at ${sizeName(size)}`, async () => {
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
});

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

const cardsOf = (count: number): PlayerWithSpends['timeline'] =>
  Array.from({ length: count }, (_, i) => ({ title: 't', artist: 'a', year: 1970 + i }));

const showEnded = async (
  page: Page,
  places: number[],
  { target = 10, cards = CARDS[0]!, lang = 'pl' }: { target?: number; cards?: number; lang?: Lang } = {},
): Promise<void> => {
  const players = Array.from({ length: 10 }, (_, i) => player(i, i === 0 ? 'me' : `p${i}`));
  players[0] = { ...players[0]!, timeline: cardsOf(cards) };
  await streamOnly(page, '**/api/player/events**', {
    phase: 'ended',
    answerMode: 'type',
    answerMs: 20_000,
    target,
    times: DEFAULT_SETTINGS.times,
    me: players[0],
    players,
    table: { ...table, target },
    standings: players.map(({ id }, i) => ({ playerId: id, place: places[i] ?? i + 1 })),
    selection: null,
    phoneHost: null,
  });
  await page.evaluate((value) => localStorage.setItem('music-party-lang', value), lang);
  await page.reload();
};

const openEnded = async (page: Page, places: number[]): Promise<void> => {
  await showEnded(page, places);
  await joinWithoutLobby(page);
  await expect(page.getByTestId('phone-end')).toBeVisible();
};

test('the phone of place 1 shows its record at 320 px', { tag: '@phone-only' }, async ({ party }) => {
  const page = await party.openPhone();
  await page.setViewportSize({ width: 320, height: 568 });
  await openEnded(page, PLACES);

  const card = page.getByTestId('phone-end-hero');
  await expect(card).toHaveAttribute('data-medal', 'gold');
  await expect(page.getByTestId('phone-end-tag')).toHaveText('Złota płyta');
  await expect(page.getByTestId('phone-end-title')).toHaveText('Wygrywasz!');
  await expect(card).not.toContainText('miejsce');
  await expect(page.getByTestId('phone-end-notes')).toHaveAttribute('data-count', '18');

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
  await expect(items.first()).toContainText('(Ty)');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(
    true,
  );
  const box = (await card.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  const title = (await page.getByTestId('phone-end-title').boundingBox())!;
  expect(title.height).toBeLessThan(50);
  expect(title.x + title.width).toBeLessThanOrEqual(box.x + box.width);
  const tag = (await page.getByTestId('phone-end-tag').boundingBox())!;
  expect(tag.x + tag.width).toBeLessThanOrEqual(box.x + box.width);
  const list = page.getByTestId('phone-end-list');
  expect(await list.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  await items.last().scrollIntoViewIfNeeded();
  await expect(items.last()).toBeInViewport();
});

const HERO_PADDING_PX = 16;
const TWO_TAG_LINES_PX = 30;

test(
  'the tag and the title of each place stay inside the card at 320 px',
  { tag: '@phone-only' },
  async ({ party }) => {
    const page = await party.openPhone();
    await page.setViewportSize({ width: 320, height: 568 });
    await openEnded(page, []);
    const cases: { lang: Lang; place: number }[] = [
      { lang: 'pl', place: 1 },
      { lang: 'pl', place: 2 },
      { lang: 'pl', place: 3 },
      { lang: 'pl', place: 10 },
      { lang: 'en', place: 3 },
      { lang: 'en', place: 10 },
    ];

    for (const { lang, place } of cases) {
      await test.step(`place ${place}, ${lang}`, async () => {
        await showEnded(page, [place], { lang });
        const hero = page.getByTestId('phone-end-hero');
        await expect(hero).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        const tag = page.getByTestId('phone-end-tag');
        const contentRight = (await right(hero)) - HERO_PADDING_PX;
        expect((await tag.boundingBox())!.height).toBeLessThan(TWO_TAG_LINES_PX);
        expect(await right(tag)).toBeLessThanOrEqual(contentRight);
        const lastLetter = page.getByTestId('phone-end-title').locator('span > span').last();
        expect(await right(lastLetter)).toBeLessThanOrEqual(contentRight);
      });
    }
  },
);

const MIN_LABEL_SPACE_PX = 6;
const BAR_SPACING_PX = 3;
const BAR_WIDTHS: { target: number; cards: number; barAt: Record<number, number> }[] = [
  { target: 5, cards: 5, barAt: { 320: 19, 360: 23, 390: 26 } },
  { target: 10, cards: 10, barAt: { 320: 8, 360: 10, 390: 11 } },
  { target: 15, cards: 4, barAt: { 320: 4, 360: 5, 390: 6 } },
  { target: 20, cards: 20, barAt: { 320: 2, 360: 3, 390: 4 } },
  { target: 20, cards: 23, barAt: { 320: 1, 360: 2, 390: 3 } },
];

const barBoxes = async (page: Page): Promise<{ widths: number[]; spaces: number[]; left: number; free: number }> =>
  page.getByTestId('cards-bars').evaluate((el) => {
    const row = el.getBoundingClientRect();
    const boxes = [...el.children].map((bar) => bar.getBoundingClientRect());

    return {
      widths: boxes.map((box) => box.width),
      spaces: boxes.slice(1).map((box, i) => box.left - boxes[i]!.right),
      left: boxes[0]!.left - row.left,
      free: row.right - boxes.at(-1)!.right,
    };
  });

test('the card bars have the same whole width on each phone', { tag: '@phone-only' }, async ({ party }) => {
  const page = await party.openPhone();
  await openEnded(page, []);

  for (const { target, cards, barAt } of BAR_WIDTHS) {
    await showEnded(page, [], { target, cards });

    for (const [width, bar] of Object.entries(barAt)) {
      await test.step(`${cards} cards of ${target} at ${width} px`, async () => {
        await page.setViewportSize({ width: Number(width), height: 640 });
        const count = Math.max(target, cards);
        const { free, ...bars } = await barBoxes(page);
        expect(bars).toEqual({
          widths: Array(count).fill(bar),
          spaces: Array(count - 1).fill(BAR_SPACING_PX),
          left: 0,
        });
        expect(free).toBeGreaterThanOrEqual(0);
        expect(free).toBeLessThan(count);
      });
    }
  }
});

test('the card bars stay inside the tile with twice the target', { tag: '@phone-only' }, async ({ party }) => {
  const page = await party.openPhone();
  await page.setViewportSize({ width: 320, height: 568 });
  await openEnded(page, []);
  await showEnded(page, [], { target: 20, cards: 40 });

  const { widths, spaces, free } = await barBoxes(page);
  expect(widths).toEqual(Array(40).fill(1));
  expect(spaces).toEqual(Array(39).fill(1));
  expect(free).toBeGreaterThanOrEqual(0);
});

test('the label of each tile stands clear of its count at 320 px', { tag: '@phone-only' }, async ({ party }) => {
  const page = await party.openPhone();
  await page.setViewportSize({ width: 320, height: 568 });
  await openEnded(page, []);

  for (const lang of ['pl', 'en'] as const) {
    for (const cards of [20, 23, 40]) {
      await test.step(`${cards} / 20, ${lang}`, async () => {
        await showEnded(page, [], { target: 20, cards, lang });
        await expect(page.getByTestId('cards-value')).toHaveText(`${cards} / 20`);
        await page.evaluate(() => document.fonts.ready);

        for (const value of ['tokens-value', 'cards-value']) {
          const space = await page.getByTestId(value).evaluate((el) => {
            const text = document.createRange();
            text.selectNodeContents(el.previousElementSibling!);

            return el.getBoundingClientRect().left - text.getBoundingClientRect().right;
          });
          const tile = page.getByTestId(value).locator('xpath=ancestor::*[@data-testid][1]');
          expect(space, value).toBeGreaterThanOrEqual(MIN_LABEL_SPACE_PX);
          expect(await right(page.getByTestId(value))).toBeLessThanOrEqual(await right(tile));
        }
      });
    }
  }
});

test('the phone shows the end screen lit and still with reduced motion', { tag: '@phone-only' }, async ({ party }) => {
  const page = await party.openPhone();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openEnded(page, []);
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
