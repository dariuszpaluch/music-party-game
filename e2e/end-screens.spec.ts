// The end screens with made-up views: the TV podium (a shared place, 10 players, both TV sizes) and the phone hero
// cards by place. The stream of the screen is replaced by one `view` event, so no game has to be played to the end.
import type { Page } from '@playwright/test';

import { AVATARS } from '../src/shared/avatars';
import type { HostView, PlayerView, PublicPlayer, TableView } from '../src/shared/game';
import { DEFAULT_SETTINGS, MAX_TOKENS } from '../src/shared/game';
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
  name: NAMES[index],
  color: '#5CC8FF',
  avatar: AVATARS[index],
  phone: true,
  tokens: MAX_TOKENS - (index % 3),
  timeline: Array.from({ length: CARDS[index] }, (_, i) => ({
    title: 't',
    artist: 'a',
    year: 1970 + i * 3,
  })),
  stats: { steals: index % 3, right: CARDS[index] - 1 },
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

const hostEnded = (count: number): HostView => ({
  phase: 'ended',
  undo: null,
  players: Array.from({ length: count }, (_, i) => player(i)),
  table,
  turnId: null,
  problem: null,
  target: 10,
  settings: DEFAULT_SETTINGS,
  standings: Array.from({ length: count }, (_, i) => ({
    playerId: `p${i}`,
    place: PLACES[i],
  })),
});

for (const size of [
  { width: 1440, height: 810 },
  { width: 1920, height: 1080 },
]) {
  test(
    `the TV podium shows a shared 1st place and fits ${size.width}x${size.height} with 10 players`,
    { tag: '@desktop-only' },
    async ({ party }) => {
      const host = await party.openHost();
      await host.setViewportSize(size);
      await streamOnly(host, '**/api/host/events', hostEnded(10));
      await host.reload();

      await expect(host.getByTestId('host-end')).toBeVisible();
      // 2nd, 1st, 3rd on screen: the real places of the first three rows, 1 and 1 shared
      const slots = host.getByTestId('end-podium-slot');
      await expect(slots).toHaveCount(3);
      expect(await slots.evaluateAll((all) => all.map((el) => el.getAttribute('data-place')))).toEqual(['1', '1', '3']);
      await expect(host.getByTestId('crown')).toHaveCount(2);
      await expect(slots.first()).toContainText('Tomek');
      await expect(slots.first()).toContainText('10 kart · 1 kradz. · 4 żet.');
      await expect(host.getByTestId('end-last-song')).toHaveText(
        'Ostatnia piosenka: Lady Pank · Mniej niż zero (1983)',
      );
      // The other 7 players are in the table with their timelines and real places
      const rows = host.getByTestId('end-row');
      await expect(rows).toHaveCount(7);
      await expect(rows.first()).toHaveAttribute('data-place', '4');
      await expect(rows.first()).toContainText('1970');
      // No page scroll: the table scrolls inside, the footer stays on screen
      expect(await host.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight)).toBe(true);
      await expect(host.getByTestId('play-again')).toBeInViewport();
    },
  );
}

test('the TV end screen shows everything at once with reduced motion', { tag: '@desktop-only' }, async ({ party }) => {
  const host = await party.openHost();
  await host.emulateMedia({ reducedMotion: 'reduce' });
  await streamOnly(host, '**/api/host/events', hostEnded(4));
  await host.reload();
  await expect(host.getByTestId('end-podium-slot')).toHaveCount(3);
  const animated = await host.evaluate(
    () =>
      [...document.querySelectorAll('[data-testid="end-podium-slot"] *, [data-testid="end-row"]')].filter(
        (el) => getComputedStyle(el).animationName !== 'none',
      ).length,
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
