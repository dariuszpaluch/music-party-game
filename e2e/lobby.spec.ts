import type { Page } from '@playwright/test';

import { expect, test } from './support';

/**
 * Whether the page scrolls (the lobby must fit the screen), and whether a Start button is in view.
 * @param host - Host page.
 */
const overflow = (host: Page): Promise<{ page: number; startInView: boolean }> =>
  host.evaluate(() => {
    const root = document.documentElement;
    const start = document.querySelector('[data-testid="start-game"]')?.getBoundingClientRect();
    return { page: root.scrollHeight - root.clientHeight, startInView: !!start && start.bottom <= window.innerHeight };
  });

test(
  'Start is off and says what is missing, until Spotify, a speaker, a deck and a player are there',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const host = await party.openHost();
    const missing = host.getByTestId('start-missing');
    await expect(host.getByTestId('start-game')).toBeDisabled();
    // The default deck is picked; Spotify and the players are missing
    await expect(missing).toHaveText('Brakuje: połączenia ze Spotify, graczy przy stole');
    await expect(host.getByTestId('spotify-alert')).toContainText(
      'Spotify nie jest połączone. Bez tego piosenki nie zagrają.',
    );

    await party.joinByApi('Kasia');
    await expect(missing).toHaveText('Brakuje: połączenia ze Spotify');
    await host.getByTestId('spotify-connect').click();
    await expect(missing).toHaveText('Brakuje: głośnika');
    await host.getByTestId('speaker').selectOption({ label: 'Sonos Salon' });
    await expect(missing).toHaveCount(0);
    await expect(host.getByTestId('start-game')).toBeEnabled();

    await host.getByTestId('deck-aaae0001').click();
    await expect(missing).toHaveText('Brakuje: wybranej talii');
    await expect(host.getByTestId('start-game')).toBeDisabled();
  },
);

test(
  'the lobby adds a player without a phone on Enter and shows the device of each player',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const host = await party.openHost();
    await party.joinByApi('Kasia');
    await host.getByTestId('quick-add-name').fill('babcia');
    await host.getByTestId('quick-add-name').press('Enter');
    const chips = host.getByTestId('player-chip');
    await expect(chips).toHaveCount(2);
    await expect(chips.filter({ hasText: 'Kasia' }).getByTestId('player-device')).toHaveAttribute(
      'data-device',
      'phone',
    );
    const babcia = chips.filter({ hasText: 'Babcia' }).getByTestId('player-device');
    await expect(babcia).toHaveAttribute('data-device', 'host');
    await expect(babcia).toHaveText('host');
    await expect(host.getByTestId('quick-add-name')).toHaveValue('');
    // The same name twice is refused with its reason
    await host.getByTestId('quick-add-name').fill('Babcia');
    await host.getByTestId('quick-add').click();
    await expect(host.getByTestId('quick-add-name')).toHaveAttribute('aria-invalid', 'true');
    await expect(host.getByRole('alert').filter({ hasText: 'To imię jest już zajęte' })).toBeVisible();
  },
);

test('the lobby header opens the rules and goes full screen', { tag: '@desktop-only' }, async ({ party }) => {
  const host = await party.openHost();
  await host.getByTestId('rules-open').click();
  await expect(host.getByTestId('rules-screen')).toBeVisible();
  await host.getByTestId('rules-close').click();
  await expect(host.getByTestId('rules-screen')).toHaveCount(0);
  await expect(host.getByTestId('fullscreen-toggle')).toHaveText('Pełny ekran');
});

for (const [width, height] of [
  [1920, 1080],
  [1440, 1080],
  [1440, 810],
]) {
  test(`the lobby with 8 players fits a ${width}x${height} TV`, { tag: '@desktop-only' }, async ({ party }) => {
    const host = await party.openHost();
    await host.setViewportSize({ width, height });
    for (const name of ['Kasia', 'Ola', 'Tomek', 'Marta', 'Darek', 'Ewa', 'Jan', 'Basia']) await party.joinByApi(name);
    await expect(host.getByTestId('player-chip')).toHaveCount(8);
    await host.getByTestId('spotify-connect').click();
    await expect(host.getByTestId('spotify-state')).toBeVisible();
    // Only the lists scroll inside: the page does not, and Start stays in view
    expect(await overflow(host)).toEqual({ page: 0, startInView: true });
    await host.screenshot({ path: test.info().outputPath(`lobby-${width}x${height}.png`) });
  });
}
