import type { Page } from '@playwright/test';

import { expect, test } from './support';

/**
 * Types a name on the phone and taps "Dołącz do gry".
 * @param phone - The guest's page, on `/`.
 * @param name - Name to type.
 */
const joinAs = async (phone: Page, name: string): Promise<void> => {
  await phone.getByTestId('name-input').fill(name);
  await phone.getByTestId('join-button').click();
};

/**
 * The player chips on a screen.
 * @param screen - Host or phone page.
 */
const chips = (screen: Page) => screen.getByTestId('player-chip');

test(
  'a guest scans the code, types a name and appears in the lobby at once',
  { tag: ['@phone-only', '@ios'] },
  async ({ page, party, baseURL }) => {
    const host = await party.openHost();
    await expect(host).toHaveURL('/admin');
    await expect(host.getByTestId('player-count')).toHaveText('0 graczy · czekamy na resztę');
    await expect(host.getByTestId('join-url')).toHaveText(`${baseURL}/`);
    await expect(host.getByTestId('join-qr')).toBeVisible();

    await page.goto('/');
    await joinAs(page, 'Tomek');

    await expect(page.getByTestId('my-name')).toHaveText('Tomek');
    await expect(chips(host)).toHaveText(['Tomek']);
    await expect(host.getByTestId('player-count')).toHaveText('1 gracz · czekamy na resztę');
    await party.joinByApi('Kasia');
    await expect(chips(host)).toHaveText(['Tomek', 'Kasia']);
    await expect(chips(page)).toHaveText(['Tomek (Ty)', 'Kasia']);
  },
);

test('an empty or taken name is refused with a clear message', { tag: '@phone-only' }, async ({ page, party }) => {
  await party.joinByApi('Łukasz');
  await page.goto('/');

  await joinAs(page, '   ');
  await expect(page.getByTestId('join-error')).toHaveText('Wpisz swoje imię.');
  await joinAs(page, 'lukasz');
  await expect(page.getByTestId('join-error')).toHaveText(
    'To imię jest już zajęte. Dodaj na przykład pierwszą literę nazwiska.',
  );
  await page.getByRole('radio', { name: 'EN', exact: true }).click();
  await expect(page.getByTestId('join-error')).toHaveText(
    'This name is taken. Add, for example, the first letter of your surname.',
  );

  await joinAs(page, 'Łukasz K');
  await expect(page.getByTestId('my-name')).toHaveText('Łukasz K');
});

test(
  'the name gets a capital letter and stops at 10 characters, with a counter',
  { tag: '@phone-only' },
  async ({ page, party: _game }) => {
    await page.goto('/');
    const input = page.getByTestId('name-input');

    await input.fill('tomek');
    await expect(input).toHaveValue('Tomek');
    await expect(page.getByTestId('name-count')).toHaveText('5 / 10');
    await input.fill('wmmmmmmmmmmmm');
    await expect(input).toHaveValue('Wmmmmmmmmm');
    await expect(page.getByTestId('name-count')).toHaveText('10 / 10');
  },
);

test(
  'a guest picks an avatar, the taken ones are greyed out, and the avatar stays after a reload',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    await party.joinByApi('Kasia');
    await page.goto('/');
    const option = (id: string) => page.locator(`[data-testid="avatar-option"][data-avatar="${id}"]`);

    await expect(page.getByTestId('avatar-option')).toHaveCount(12);
    await expect(option('kasia')).toBeDisabled();
    await expect(option('rudy')).toBeEnabled();
    await option('rudy').click();
    await expect(option('rudy')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('avatar-roll').click();
    await expect(option('rudy')).toHaveAttribute('aria-pressed', 'false');
    await option('panda').click();
    await joinAs(page, 'Tomek');

    const mine = page.getByTestId('phone-lobby').locator('img').first();
    await expect(mine).toHaveAttribute('src', '/public/avatars/panda.svg');
    await page.reload();
    await expect(mine).toHaveAttribute('src', '/public/avatars/panda.svg');
    const host = await party.openHost();
    await expect(host.getByTestId('player-chip').nth(1).locator('img')).toHaveAttribute(
      'src',
      '/public/avatars/panda.svg',
    );
  },
);

test(
  'a reloaded phone gets its seat back and a reloaded host keeps the lobby',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const host = await party.openHost();
    await page.goto('/');
    await joinAs(page, 'Tomek');
    const lobby = page.getByTestId('phone-lobby');
    const seat = await lobby.getAttribute('data-player-id');

    await page.reload();
    await expect(lobby).toHaveAttribute('data-player-id', seat ?? '');
    await expect(page.getByTestId('name-input')).toHaveCount(0);
    await host.reload();
    await expect(chips(host)).toHaveText(['Tomek']);
  },
);

test('a phone that loses Wi-Fi gets its seat back and catches up', { tag: '@phone-only' }, async ({ page, party }) => {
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
});

test(
  'a phone with a seat the server does not know gets the join form and forgets the seat',
  { tag: '@phone-only' },
  async ({ page, party: _game }) => {
    await page.addInitScript(() => {
      if (!localStorage.getItem('music-party-seat'))
        localStorage.setItem('music-party-seat', JSON.stringify({ playerId: 'gone', token: 'gone-token' }));
    });
    await page.goto('/');

    await expect(page.getByTestId('name-input')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('music-party-seat'))).toBeNull();
    await page.reload();
    await expect(page.getByTestId('name-input')).toBeVisible();
  },
);

test(
  'the host screen shows the QR code even when the first request for the link fails',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const host = await party.openHost();
    let failed = false;
    await host.route('**/api/host/join', (route) => {
      if (failed) return route.continue();
      failed = true;
      return route.fulfill({ status: 404, body: '' });
    });
    await host.reload();
    await expect(host.getByTestId('join-qr')).toBeVisible({ timeout: 10_000 });
    expect(failed).toBe(true);
  },
);

// `party` gives the test its own game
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
