import type { Page } from '@playwright/test';

import { AVATARS } from '../src/shared/avatars';
import { DEFAULT_SETTINGS, PLAYER_COLORS, type TvView } from '../src/shared/game';
import { expect, test } from './support';

const ICON_ONLY_FROM = 15;

const lobbyView = (count: number): TvView => ({
  phase: 'lobby',
  undo: null,
  players: Array.from({ length: count }, (_, i) => ({
    id: `p${i}`,
    name: i === 1 ? 'Wmmmmmmmmm' : `Gracz ${i}`,
    color: PLAYER_COLORS[i % PLAYER_COLORS.length],
    avatar: AVATARS[i % AVATARS.length],
    phone: i % 3 !== 1,
    tokens: 2,
    timeline: [],
    stats: { steals: 0, right: 0 },
    canSkipSong: false,
    canTrade: false,
    canSteal: false,
    away: false,
  })),
  table: null,
  turnId: null,
  problem: null,
  songDurationMs: null,
  songPlayId: null,
  hostDataVersions: { collections: 'v1', music: 'v1' },
  revealedSpotifyId: null,
  target: 10,
  settings: DEFAULT_SETTINGS,
  standings: null,
  next: null,
  canOmitSong: false,
  introId: null,
});

const showLobby = async (tv: Page, count: number): Promise<void> => {
  await tv.unroute('**/api/host/events');
  await tv.route('**/api/host/events', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: `event: view\ndata: ${JSON.stringify(lobbyView(count))}\n\n`,
    }),
  );
  await tv.reload();
  await expect(tv.getByTestId('player-chip')).toHaveCount(count);
  await expect(tv.getByTestId('join-url')).toBeVisible();
};

const overflow = (tv: Page): Promise<{ page: number; startInView: boolean }> =>
  tv.evaluate(() => {
    const root = document.documentElement;
    const start = document.querySelector('[data-testid="start-game"]')?.getBoundingClientRect();

    return { page: root.scrollHeight - root.clientHeight, startInView: !!start && start.bottom <= window.innerHeight };
  });

test(
  'the lobby header opens the rules, and Start says what is missing until Spotify, a speaker, a collection and a player are there',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    const fullscreen = tv.getByTestId('fullscreen-toggle');
    await expect(fullscreen).toHaveText('Pełny ekran');
    await fullscreen.click();
    await expect(fullscreen).toHaveAccessibleName('Wyjdź z pełnego ekranu');
    await expect(fullscreen).not.toHaveAttribute('aria-pressed');
    await fullscreen.click();
    await expect(fullscreen).toHaveAccessibleName('Pełny ekran');
    await tv.getByTestId('rules-open').click();
    await expect(tv.getByTestId('rules-screen')).toBeVisible();
    await tv.getByTestId('rules-close').click();
    await expect(tv.getByTestId('rules-screen')).toHaveCount(0);

    const missing = tv.getByTestId('start-missing');
    await expect(tv.getByTestId('start-game')).toBeDisabled();
    await expect(missing).toHaveText('Brakuje: połączenia ze Spotify, graczy przy stole');
    await expect(tv.getByTestId('spotify-alert')).toContainText(
      'Spotify nie jest połączone. Bez tego piosenki nie zagrają.',
    );

    await party.joinByApi('Kasia');
    await expect(missing).toHaveText('Brakuje: połączenia ze Spotify');
    await tv.getByTestId('spotify-connect').click();
    await expect(missing).toHaveText('Brakuje: głośnika');
    await tv.getByTestId('speaker').selectOption({ label: 'Sonos Salon' });
    await expect(missing).toHaveCount(0);
    await expect(tv.getByTestId('start-game')).toBeEnabled();

    await tv.getByTestId('collection-fx-oldies').click();
    await expect(missing).toHaveText('Brakuje: wybranej kolekcji');
    await expect(tv.getByTestId('start-game')).toBeDisabled();
  },
);

test(
  'the lobby adds a Phoneless player on Enter and shows the device of each player',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    const field = await tv.getByTestId('quick-add-name').boundingBox();
    const add = await tv.getByTestId('quick-add').boundingBox();
    expect(add?.height, 'Dodaj has the height of its field').toBe(field?.height);

    await party.joinByApi('Kasia');
    await tv.getByTestId('quick-add-name').fill('babcia');
    await tv.getByTestId('quick-add-name').press('Enter');
    const chips = tv.getByTestId('player-chip');
    await expect(chips).toHaveCount(2);
    await expect(chips.filter({ hasText: 'Kasia' }).getByTestId('player-device')).toHaveAttribute(
      'data-device',
      'phone',
    );
    const babcia = chips.filter({ hasText: 'Babcia' }).getByTestId('player-device');
    await expect(babcia).toHaveAttribute('data-device', 'phoneless');
    await expect(babcia).toHaveText('host');
    await expect(tv.getByTestId('quick-add-name')).toHaveValue('');
    await tv.getByTestId('quick-add-name').fill('Babcia');
    await tv.getByTestId('quick-add').click();
    await expect(tv.getByTestId('quick-add-name')).toHaveAttribute('aria-invalid', 'true');
    await expect(tv.getByRole('alert').filter({ hasText: 'To imię jest już zajęte' })).toBeVisible();
  },
);

test(
  'the device chip leaves the avatar free and is only an icon from 15 players, and the waiting tile has the size of a player card',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();

    for (const count of [3, 7, 9, 14, 15]) {
      for (const height of [810, 1080]) {
        await test.step(`${count} players at 1440x${height}`, async () => {
          await tv.setViewportSize({ width: 1440, height });
          await showLobby(tv, count);
          const phoneless = tv.getByTestId('player-chip').nth(1);
          await expect(async () => {
            const card = (await phoneless.boundingBox())!;
            const waiting = (await tv.getByTestId('lobby-waiting').boundingBox())!;
            const avatar = (await phoneless.locator('img').boundingBox())!;
            const device = (await phoneless.getByTestId('player-device').boundingBox())!;
            expect(waiting.width).toBeCloseTo(card.width, 0);
            expect(waiting.height).toBeCloseTo(card.height, 0);
            expect(device.y + device.height <= avatar.y || device.x >= avatar.x + avatar.width).toBe(true);
          }).toPass({ timeout: 5_000 });

          if (count < ICON_ONLY_FROM) {
            await expect(phoneless.getByTestId('player-device')).toHaveText('host');

            return;
          }

          await expect(phoneless.getByTestId('player-device')).toHaveText('');
          await expect(phoneless.getByRole('img', { name: 'Gracz bez telefonu · host gra za niego' })).toBeVisible();
          await expect(phoneless.getByTitle('Gracz bez telefonu · host gra za niego')).toBeVisible();
          await expect(
            tv.getByTestId('player-chip').first().getByRole('img', { name: 'Gra z telefonu' }),
          ).toBeVisible();
        });
      }
    }
  },
);

test('the players and the waiting tile fit the TV without a scroll', { tag: '@desktop-only' }, async ({ party }) => {
  const tv = await party.openTv();

  for (const [count, width, height] of [
    [23, 1920, 1080],
    [23, 1440, 1080],
    [14, 1440, 1080],
    [10, 1440, 1078],
    [9, 1920, 950],
    [7, 1920, 950],
    [9, 1440, 810],
    [7, 1440, 810],
    [3, 1280, 720],
  ]) {
    await test.step(`${count} players at ${width}x${height}`, async () => {
      await tv.setViewportSize({ width, height });
      await showLobby(tv, count);
      await expect(tv.getByTestId('lobby-waiting')).toBeInViewport({ ratio: 1 });
      const list = tv.getByRole('list').filter({ has: tv.getByTestId('lobby-waiting') });
      expect(await list.evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
      expect((await overflow(tv)).page).toBe(0);
    });
  }
});

test('the lobby with 8 players and Spotify connected fits the TV', { tag: '@desktop-only' }, async ({ party }) => {
  const tv = await party.openTv();

  for (const name of ['Kasia', 'Ola', 'Tomek', 'Marta', 'Darek', 'Ewa', 'Jan', 'Basia']) {
    await party.joinByApi(name);
  }

  await expect(tv.getByTestId('player-chip')).toHaveCount(8);
  await tv.getByTestId('spotify-connect').click();
  await expect(tv.getByTestId('spotify-state')).toBeVisible();

  for (const [width, height] of [
    [1920, 1080],
    [1440, 1080],
    [1440, 810],
  ]) {
    await test.step(`8 players at ${width}x${height}`, async () => {
      await tv.setViewportSize({ width, height });
      await tv.reload();
      await expect(tv.getByTestId('player-chip')).toHaveCount(8);
      await expect(tv.getByTestId('spotify-state')).toBeVisible();
      expect(await overflow(tv)).toEqual({ page: 0, startInView: true });
      await tv.screenshot({ path: test.info().outputPath(`lobby-${width}x${height}.png`) });
    });
  }
});

test(
  'the phone lobby with 10 players shows a rules button under the joined card, and it opens the rules and comes back',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    await page.setViewportSize({ width: 390, height: 844 });

    for (const name of ['Kasia', 'Ola', 'Marta', 'Darek', 'Ewa', 'Jan', 'Basia', 'Ania', 'Zosia']) {
      await party.joinByApi(name);
    }

    await page.goto('/');
    await page.getByTestId('name-input').fill('Tomek');
    await page.getByTestId('join-button').click();
    const lobby = page.getByTestId('phone-lobby');
    await expect(lobby.getByTestId('player-chip')).toHaveCount(10);

    const button = lobby.getByRole('button', { name: 'Zasady gry' });
    await expect(button).toBeInViewport({ ratio: 1 });
    const box = (await button.boundingBox())!;
    const lobbyBox = (await lobby.boundingBox())!;
    const waiting = (await lobby.getByRole('status').boundingBox())!;
    const start = (await lobby.getByText('Na start').boundingBox())!;
    expect(box.height).toBe(48);
    expect(box.width).toBe(lobbyBox.width);
    expect(box.y).toBeGreaterThan(waiting.y + waiting.height);
    expect(box.y + box.height).toBeLessThan(start.y);

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(button).toBeInViewport({ ratio: 1 });
    await button.click();
    await expect(page.getByTestId('phone-rules')).toContainText('Cel gry');
    await expect(page.getByRole('button', { name: 'Wróć' }), 'the rules open at their top').toBeInViewport();
    await page.getByRole('button', { name: 'Wróć' }).click();
    await expect(lobby).toBeVisible();
    await expect(page.getByTestId('phone-rules')).toHaveCount(0);
  },
);
