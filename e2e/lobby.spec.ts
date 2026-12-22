import type { Page } from '@playwright/test';

import { expect, test } from './support';

const overflow = (tv: Page): Promise<{ page: number; startInView: boolean }> =>
  tv.evaluate(() => {
    const root = document.documentElement;
    const start = document.querySelector('[data-testid="start-game"]')?.getBoundingClientRect();

    return { page: root.scrollHeight - root.clientHeight, startInView: !!start && start.bottom <= window.innerHeight };
  });

test(
  'Start is off and says what is missing, until Spotify, a speaker, a collection and a player are there',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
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
  'the waiting tile has the size of a player card, and Dodaj has the height of its field',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();

    const fullFirstRow = ['Kasia', 'Ola', 'Tomek', 'Marta'];

    for (const name of fullFirstRow) {
      await party.joinByApi(name);
    }

    await expect(tv.getByTestId('player-chip')).toHaveCount(fullFirstRow.length);

    for (const height of [810, 1080]) {
      await tv.setViewportSize({ width: 1440, height });
      await expect(async () => {
        const card = await tv.getByTestId('player-chip').first().boundingBox();
        const waiting = await tv.getByTestId('lobby-waiting').boundingBox();
        expect(waiting?.width, `${height}`).toBeCloseTo(card?.width ?? 0, 0);
        expect(waiting?.height, `${height}`).toBeCloseTo(card?.height ?? 0, 0);
      }).toPass({ timeout: 5_000 });
    }

    const field = await tv.getByTestId('quick-add-name').boundingBox();
    const add = await tv.getByTestId('quick-add').boundingBox();
    expect(add?.height).toBe(field?.height);
  },
);

test('the lobby header opens the rules and goes full screen', { tag: '@desktop-only' }, async ({ party }) => {
  const tv = await party.openTv();
  await tv.getByTestId('rules-open').click();
  await expect(tv.getByTestId('rules-screen')).toBeVisible();
  await tv.getByTestId('rules-close').click();
  await expect(tv.getByTestId('rules-screen')).toHaveCount(0);
  await expect(tv.getByTestId('fullscreen-toggle')).toHaveText('Pełny ekran');
});

for (const [width, height] of [
  [1920, 1080],
  [1440, 1080],
  [1440, 810],
]) {
  test(`the lobby with 8 players fits a ${width}x${height} TV`, { tag: '@desktop-only' }, async ({ party }) => {
    const tv = await party.openTv();
    await tv.setViewportSize({ width, height });

    for (const name of ['Kasia', 'Ola', 'Tomek', 'Marta', 'Darek', 'Ewa', 'Jan', 'Basia']) {
      await party.joinByApi(name);
    }

    await expect(tv.getByTestId('player-chip')).toHaveCount(8);
    await tv.getByTestId('spotify-connect').click();
    await expect(tv.getByTestId('spotify-state')).toBeVisible();
    expect(await overflow(tv)).toEqual({ page: 0, startInView: true });
    await tv.screenshot({ path: test.info().outputPath(`lobby-${width}x${height}.png`) });
  });
}
