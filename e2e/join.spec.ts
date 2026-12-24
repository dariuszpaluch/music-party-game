import type { Locator, Page } from '@playwright/test';

import { expect, test } from './support';

const joinAs = async (phone: Page, name: string): Promise<void> => {
  await phone.getByTestId('name-input').fill(name);
  await phone.getByTestId('join-button').click();
};

const boxOf = async (target: Locator) => (await target.boundingBox())!;

/** The name field and its error text stand between the top of the screen and the bar of the button. */
const expectNameInView = async (page: Page, part: Locator): Promise<void> =>
  expect(async () => {
    const box = await boxOf(part);
    const bar = await boxOf(page.getByTestId('join-bar'));
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
  }).toPass({ timeout: 5_000 });

const chips = (screen: Page) => screen.getByTestId('player-chip');

test(
  'a guest scans the code, types a name and appears in the lobby at once',
  { tag: ['@phone-only', '@ios'] },
  async ({ page, party, baseURL }) => {
    const tv = await party.openTv();
    await expect(tv).toHaveURL('/admin');
    await expect(tv.getByTestId('player-count')).toHaveText('0 graczy · czekamy na resztę');
    await expect(tv.getByTestId('join-url')).toHaveText(`${baseURL}/`);
    await expect(tv.getByTestId('join-qr')).toBeVisible();

    await page.goto('/');
    await joinAs(page, 'Tomek');

    await expect(page.getByTestId('my-name')).toHaveText('Tomek');
    await expect(page.getByTestId('phone-lobby').getByRole('status')).toHaveText('Czekamy na rozpoczęcie gry');
    await expect(page.getByTestId('phone-lobby')).not.toContainText('czekamy na resztę');
    await expect(chips(tv)).toHaveText(['Tomek']);
    await expect(tv.getByTestId('player-count')).toHaveText('1 gracz · czekamy na resztę');
    await party.joinByApi('Kasia');
    await expect(chips(tv)).toHaveText(['Tomek', 'Kasia']);
    await expect(chips(page)).toHaveText(['Tomek (Ty)', 'Kasia']);
  },
);

test(
  'the name gets a capital letter and stops at 10 characters, and an empty or taken name is refused',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    await party.joinByApi('Łukasz');
    await page.goto('/');

    const input = page.getByTestId('name-input');
    await input.fill('tomek');
    await expect(input).toHaveValue('Tomek');
    await expect(page.getByText('5 / 10')).toBeVisible();
    await input.fill('wmmmmmmmmmmmm');
    await expect(input).toHaveValue('Wmmmmmmmmm');
    await expect(page.getByText('10 / 10')).toBeVisible();

    await joinAs(page, '   ');
    await expect(page.getByRole('alert')).toHaveText('Wpisz swoje imię.');
    await joinAs(page, 'lukasz');
    await expect(page.getByRole('alert')).toHaveText(
      'To imię jest już zajęte. Dodaj na przykład pierwszą literę nazwiska.',
    );
    await page.getByRole('radio', { name: 'EN', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText(
      'This name is taken. Add, for example, the first letter of your surname.',
    );

    await joinAs(page, 'Łukasz K');
    await expect(page.getByTestId('my-name')).toHaveText('Łukasz K');
  },
);

test(
  'a guest chooses an avatar that is not taken, and a reloaded phone and TV keep the Player and the avatar',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    await party.joinByApi('Kasia');
    await page.goto('/');
    const option = (id: string) => page.locator(`[data-testid="avatar-option"][data-avatar="${id}"]`);

    await expect(page.getByTestId('avatar-option')).toHaveCount(24);
    await expect(option('avatar-1')).toBeDisabled();
    await expect(option('avatar-1')).toHaveAccessibleName('Awatar 1, zajęty');
    await expect(option('avatar-12')).toBeEnabled();
    await option('avatar-12').click();
    await expect(option('avatar-12')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('avatar-roll').click();
    await expect(option('avatar-12')).toHaveAttribute('aria-pressed', 'false');
    await option('avatar-9').click();
    await joinAs(page, 'Tomek');

    const lobby = page.getByTestId('phone-lobby');
    const mine = lobby.locator('img').first();
    await expect(mine).toHaveAttribute('src', '/public/avatars/avatar-9.svg');
    const joinedPlayer = await lobby.getAttribute('data-player-id');
    expect(joinedPlayer).toBeTruthy();
    await page.reload();
    await expect(lobby).toHaveAttribute('data-player-id', joinedPlayer!);
    await expect(page.getByTestId('name-input')).toHaveCount(0);
    await expect(mine).toHaveAttribute('src', '/public/avatars/avatar-9.svg');

    const tv = await party.openTv();
    await tv.reload();
    await expect(chips(tv)).toHaveText(['Kasia', 'Tomek']);
    await expect(chips(tv).nth(1).locator('img')).toHaveAttribute('src', '/public/avatars/avatar-9.svg');
  },
);

test(
  'a phone that loses Wi-Fi gets its Player back and catches up',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    await page.goto('/');
    await joinAs(page, 'Tomek');
    await expect(chips(page)).toHaveText(['Tomek (Ty)']);

    await page.context().setOffline(true);
    await party.dropStreams();
    await party.joinByApi('Ola');
    await expect(chips(page)).toHaveText(['Tomek (Ty)']);
    await page.context().setOffline(false);

    await expect(chips(page)).toHaveText(['Tomek (Ty)', 'Ola'], { timeout: 10_000 });
    await expect(page.getByTestId('my-name')).toHaveText('Tomek');
  },
);

test(
  'a phone with a Player key the server does not know gets the join form and forgets the key',
  { tag: '@phone-only' },
  async ({ page, party: _game }) => {
    await page.addInitScript(() => {
      if (!localStorage.getItem('music-party-player-key')) {
        localStorage.setItem('music-party-player-key', JSON.stringify({ playerId: 'gone', playerKey: 'gone-key' }));
      }
    });
    await page.goto('/');

    await expect(page.getByTestId('name-input')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('music-party-player-key'))).toBeNull();
    await page.reload();
    await expect(page.getByTestId('name-input')).toBeVisible();
  },
);

test(
  'the TV shows the QR code even when the first request for the link fails',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    let failed = false;
    await tv.route('**/api/host/join', (route) => {
      if (failed) {
        return route.continue();
      }

      failed = true;

      return route.fulfill({ status: 404, body: '' });
    });
    await tv.reload();
    await expect(tv.getByTestId('join-qr')).toBeVisible({ timeout: 10_000 });
    expect(failed).toBe(true);
  },
);

test(
  'the phone switches between Polish and English and remembers it',
  { tag: '@phone-only' },
  async ({ page, party: _game }) => {
    await page.goto('/');
    await expect(page.getByTestId('join-button')).toHaveText('Dołącz do gry');

    await page.getByRole('radio', { name: 'EN', exact: true }).click();
    await expect(page.getByTestId('join-button')).toHaveText('Join the game');
    await page.reload();
    await expect(page.getByTestId('join-button')).toHaveText('Join the game');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');

    await joinAs(page, 'Tomek');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/You're\s+in the game!/);
  },
);

for (const { width, titlePx } of [
  { width: 390, titlePx: 40 },
  { width: 360, titlePx: 40 },
  { width: 320, titlePx: 32 },
]) {
  test(
    `at ${width} px the join form has its title in one line in the middle, and the full logo next to the header buttons`,
    { tag: '@phone-only' },
    async ({ page, party: _game }) => {
      await page.setViewportSize({ width, height: 640 });
      await page.goto('/');

      for (const [lang, text] of [
        ['PL', 'Jak masz na imię?'],
        ['EN', "What's your name?"],
      ]) {
        await page.getByRole('radio', { name: lang, exact: true }).click();
        const title = page.getByRole('heading', { level: 1 });
        await expect(title).toHaveText(text);
        await expect(title).toHaveCSS('font-size', `${titlePx}px`);
        const line = await title.evaluate(async (heading) => {
          await document.fonts.ready;
          const range = document.createRange();
          range.selectNodeContents(heading);
          const { left, right, height } = range.getBoundingClientRect();

          return { left, right, height };
        });
        expect(line.height).toBeLessThan(titlePx * 1.5);
        expect(line.left).toBeGreaterThanOrEqual(0);
        expect((line.left + line.right) / 2).toBeCloseTo(width / 2, 0);

        const logo = page.getByRole('img', { name: 'Music Party' });
        await expect(logo.getByText('MUSIC')).toBeVisible();
        await expect(logo.getByText('PARTY')).toBeVisible();
        const logoBox = await boxOf(logo);
        const switchBox = await boxOf(page.getByRole('radiogroup'));
        const buttonBox = await boxOf(page.getByTestId('fullscreen-toggle'));
        expect(logoBox.x).toBeGreaterThanOrEqual(0);
        expect(logoBox.x + logoBox.width).toBeLessThanOrEqual(switchBox.x);
        expect(switchBox.x + switchBox.width).toBeLessThanOrEqual(buttonBox.x);
        expect(buttonBox.x + buttonBox.width).toBeLessThanOrEqual(width);
      }
    },
  );
}

for (const { width, height } of [
  { width: 390, height: 844 },
  { width: 360, height: 640 },
  { width: 320, height: 568 },
  { width: 320, height: 300 },
]) {
  test(
    `the join button stays at the bottom of the screen at ${width}x${height}, and the form scrolls behind it to its end`,
    { tag: '@phone-only' },
    async ({ page, party: _game }) => {
      await page.setViewportSize({ width, height });
      await page.goto('/');
      const button = page.getByTestId('join-button');
      const bar = page.getByTestId('join-bar');

      const expectAtBottom = async (): Promise<void> => {
        await expect(button).toBeInViewport({ ratio: 1 });
        const box = await boxOf(bar);
        expect(box.y + box.height).toBeCloseTo(height, 0);
        expect(box.x).toBe(0);
        expect(box.width).toBe(width);
      };

      await expect(page.getByTestId('avatar-option')).toHaveCount(24);
      await expectAtBottom();

      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await expectAtBottom();
      await page.getByTestId('avatar-grid').evaluate((grid) => grid.scrollTo(0, grid.scrollHeight));
      const lastAvatar = await boxOf(page.getByTestId('avatar-option').last());
      expect(lastAvatar.y + lastAvatar.height).toBeLessThanOrEqual((await boxOf(bar)).y);

      await button.click();
      await expect(page.getByRole('alert')).toHaveText('Wpisz swoje imię.');
      await expectNameInView(page, page.getByRole('alert'));
      await expectNameInView(page, page.getByTestId('name-input'));
      await expectAtBottom();
    },
  );
}

for (const { width, height } of [
  { width: 390, height: 844 },
  { width: 360, height: 640 },
  { width: 320, height: 568 },
]) {
  test(
    `at ${width}x${height} the avatars stand four in a row in their own scroll, and the chosen one is in view`,
    { tag: ['@phone-only', '@ios'] },
    async ({ page, party }) => {
      await page.addInitScript(() => {
        const alwaysLast = () => 0.99;
        Math.random = alwaysLast;
      });
      await party.joinByApi('Kasia');
      await page.setViewportSize({ width, height });
      await page.goto('/');
      const options = page.getByTestId('avatar-option');
      const grid = page.getByTestId('avatar-grid');
      const bar = page.getByTestId('join-bar');
      const chosen = page.locator('[data-testid="avatar-option"][aria-pressed="true"]');
      const order = () => options.evaluateAll((all) => all.map((option) => option.getAttribute('data-avatar')));

      const expectInView = async (option: Locator): Promise<void> =>
        expect(async () => {
          const box = await boxOf(option);
          const gridBox = await boxOf(grid);
          expect(box.y).toBeGreaterThanOrEqual(Math.max(0, gridBox.y));
          expect(box.y + box.height).toBeLessThanOrEqual(Math.min(gridBox.y + gridBox.height, (await boxOf(bar)).y));
        }).toPass({ timeout: 5_000 });

      await expect(chosen).toHaveAttribute('data-avatar', 'avatar-31');
      await expect(chosen).toHaveAccessibleName('Awatar 24');
      await expectInView(chosen);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      const firstOrder = await order();
      expect(firstOrder.slice(0, 4)).toContain('avatar-31');

      const tops = await options.evaluateAll((all) => all.map((option) => (option as HTMLElement).offsetTop));
      const rows = [...new Set(tops)];
      expect(rows.map((top) => tops.filter((other) => other === top).length)).toEqual([4, 4, 4, 4, 4, 4]);

      const thumb = page.getByTestId('avatar-scroll-thumb');
      await expect(thumb).toBeVisible();
      const thumbTop = (await boxOf(thumb)).y;

      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const gridBox = await boxOf(grid);
      const gridBottom = gridBox.y + gridBox.height;
      expect(gridBottom).toBeCloseTo((await boxOf(bar)).y, 0);
      const thirdRow = await boxOf(options.nth(11));
      expect(thirdRow.y + thirdRow.height).toBeLessThan(gridBottom);
      expect((await boxOf(options.nth(12))).y).toBeLessThan(gridBottom);
      await page.evaluate(() => window.scrollTo(0, 0));

      await page.getByTestId('avatar-roll').click();
      await expect(chosen).toHaveAttribute('data-avatar', 'avatar-30');
      await expectInView(chosen);
      expect(await order()).toEqual(firstOrder);
      const pageScroll = await page.evaluate(() => window.scrollY);
      await expect.poll(async () => (await boxOf(thumb)).y + pageScroll).toBeGreaterThan(thumbTop);

      await grid.evaluate((box) => box.scrollTo(0, 0));
      await options.last().focus();
      await expectInView(options.last());
    },
  );
}

test(
  'the avatars keep their place when the keyboard makes the page lower',
  { tag: '@phone-only' },
  async ({ page, party: _game }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const grid = page.getByTestId('avatar-grid');
    const lastOption = page.getByTestId('avatar-option').last();
    await expect(page.locator('[data-testid="avatar-option"][aria-pressed="true"]')).toBeVisible();
    await grid.evaluate((box) => box.scrollTo(0, 60));
    const before = await boxOf(lastOption);
    await page.getByTestId('name-input').focus();

    for (const height of [500, 844]) {
      await page.setViewportSize({ width: 390, height });
      await expect(page.getByTestId('join-button')).toBeInViewport({ ratio: 1 });
      expect(await boxOf(lastOption)).toEqual(before);
      expect((await boxOf(grid)).height).toBeGreaterThan(3 * before.height);
    }
  },
);

test(
  'the name field stays in view when the keyboard makes the page lower',
  { tag: '@phone-only' },
  async ({ page, party: _game }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/');
    await page.getByTestId('name-input').focus();
    await page.setViewportSize({ width: 320, height: 300 });

    await expect(page.getByTestId('join-button')).toBeInViewport({ ratio: 1 });
    await expectNameInView(page, page.getByTestId('name-input'));
  },
);

test(
  'the join button and the name field stay above a keyboard that covers the page, as in iOS Safari',
  { tag: ['@phone-only', '@ios'] },
  async ({ page, party: _game }) => {
    // Playwright has no on-screen keyboard: this visual viewport gets lower and the page keeps its height
    await page.addInitScript(() => {
      const viewport = Object.assign(new EventTarget(), { height: window.innerHeight, offsetTop: 0, scale: 1 });
      Object.defineProperty(window, 'visualViewport', { value: viewport });
    });
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/');
    await page.getByTestId('name-input').focus();

    const moveViewport = (event: 'resize' | 'scroll', change: { height?: number; offsetTop?: number }) =>
      page.evaluate(
        ([name, next]) => {
          Object.assign(window.visualViewport!, next);
          window.visualViewport!.dispatchEvent(new Event(name));
        },
        [event, change] as const,
      );

    const barBottom = async (): Promise<number> => {
      const { y, height } = await boxOf(page.getByTestId('join-bar'));

      return Math.round(y + height);
    };

    await moveViewport('resize', { height: 300 });
    await expect.poll(barBottom).toBe(300);
    await expectNameInView(page, page.getByTestId('name-input'));

    await moveViewport('scroll', { offsetTop: 100 });
    await expect.poll(barBottom).toBe(400);

    await moveViewport('resize', { height: 568, offsetTop: 0 });
    await expect.poll(barBottom).toBe(568);
  },
);
