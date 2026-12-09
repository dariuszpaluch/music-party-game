import { expect, test } from './support';

test(
  'the host picks editions, sees the deck size and the choice survives a reload',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const host = await party.openHost();
    const decks = host.getByTestId('decks');
    // Only the 3 editions with a file are shown
    await expect(decks.locator('label')).toHaveCount(3);
    await expect(host.getByTestId('deck-aaae0001')).toContainText('Original3');
    // Original and Summer Party have the printed card year; the info icon says where the data comes from
    await expect(host.getByTestId('deck-info-aaae0004')).toHaveAttribute('title', /wydrukowany na karcie/);
    await expect(host.getByTestId('deck-info-aaae0002')).toHaveAttribute('title', /rok: Spotify/i);
    await expect(host.getByTestId('decks-legend')).toHaveText('Talie · 1 wybrana');
    await expect(host.getByTestId('deck-aaae0008')).toHaveCount(0);
    await expect(host.getByTestId('decks-summary')).toHaveText('3 karty w talii · 2 pominięte');

    await host.getByTestId('deck-aaae0002').locator('input').click();
    await expect(host.getByTestId('decks-legend')).toHaveText('Talie · 2 wybrane');
    // The shared track counts once; rows without a link or a year are counted
    await expect(host.getByTestId('decks-summary')).toHaveText('4 karty w talii · 4 pominięte');

    await host.reload();
    await expect(host.getByTestId('decks-legend')).toHaveText('Talie · 2 wybrane');
    await host.getByTestId('deck-aaae0001').locator('input').click();
    await expect(host.getByTestId('decks-legend')).toHaveText('Talie · 1 wybrana');
    // The last one can be switched off too; then the game cannot start
    await expect(host.getByTestId('start-game')).toBeEnabled();
    await host.getByTestId('deck-aaae0002').locator('input').click();
    await expect(host.getByTestId('decks-legend')).toHaveText('Talie · 0 wybranych');
    await expect(host.getByTestId('start-game')).toBeDisabled();
    await expect(host.getByTestId('start-no-decks')).toBeVisible();
  },
);
