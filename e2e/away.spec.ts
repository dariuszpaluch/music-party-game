import type { Locator, Page } from '@playwright/test';

import { expect, startGame, test } from './support';
import { setUpTable } from './table';

test.use({ awayMs: 300 });

/** As a phone that locks its screen or goes to another app, and comes back. */
const showGame = (phone: Page, shown: boolean): Promise<void> =>
  phone.evaluate(
    (state) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
      document.dispatchEvent(new Event('visibilitychange'));
    },
    shown ? 'visible' : 'hidden',
  );

const awayMark = (tv: Page, name: string): Locator =>
  tv.getByTestId('tv-player').filter({ hasText: name }).getByTestId('tv-away');

test(
  'the TV marks a player whose phone hides the game, and the phone shows the game of now when it comes back',
  { tag: ['@phone-only', '@ios'] },
  async ({ page, party }) => {
    const { tv, phones } = await setUpTable(party, page);
    await startGame(tv);
    await expect(phones.Ola.getByTestId('phone-game')).toBeVisible();

    await showGame(phones.Ola, false);
    await expect(awayMark(tv, 'Ola')).toHaveText('nie odpowiada');
    await expect(awayMark(tv, 'Kasia')).toHaveCount(0);

    await tv.getByTestId('pause-toggle').click();
    await expect(phones.Kasia.getByTestId('phone-paused')).toBeVisible();
    await expect(phones.Ola.getByTestId('phone-paused')).toBeHidden();

    await showGame(phones.Ola, true);
    await expect(phones.Ola.getByTestId('phone-paused')).toBeVisible();
    await expect(awayMark(tv, 'Ola')).toHaveCount(0);
  },
);
