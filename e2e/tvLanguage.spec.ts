import { expect, startGame, test } from './support';
import { setUpTable } from './table';

test(
  'the host switches the TV to English in the settings, it stays after a reload, and the phones keep Polish',
  { tag: '@desktop-only' },
  async ({ page, party }) => {
    const { tv } = await setUpTable(party, page);
    await expect(tv.getByTestId('target-summary')).toHaveText('Gramy do 10 kart');

    await tv.getByTestId('settings-open').click();
    const lobbySettings = tv.getByTestId('lobby-settings');
    await expect(lobbySettings.getByRole('radio', { name: 'PL', exact: true })).toBeChecked();
    await lobbySettings.getByRole('radio', { name: 'EN', exact: true }).click();
    await expect(lobbySettings.getByRole('heading', { name: 'Settings' })).toBeVisible();
    await lobbySettings.getByTestId('settings-close').click();
    await expect(tv.getByTestId('target-summary')).toHaveText('Playing to 10 cards');
    await expect(tv.locator('html')).toHaveAttribute('lang', 'en');

    await tv.reload();
    await expect(tv.getByTestId('target-summary')).toHaveText('Playing to 10 cards');
    await expect(tv.getByTestId('collections-summary')).toHaveText('2 collections · 4 songs');

    await startGame(tv);
    await tv.getByTestId('game-settings-open').click();
    const gameSettings = tv.getByTestId('game-settings');
    await expect(gameSettings.getByTestId('end-game')).toHaveText('End game');
    await expect(gameSettings.getByRole('radio', { name: 'EN', exact: true })).toBeChecked();

    await expect(page.locator('html')).toHaveAttribute('lang', 'pl');
  },
);
