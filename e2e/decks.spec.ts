import { expect, test } from './support';

test('the host picks editions, sees the deck size and the choice survives a reload', async ({ party }) => {
  const host = await party.openHost();
  const decks = host.getByTestId('decks');
  await expect(decks.locator('label')).toHaveCount(12);
  await expect(host.getByTestId('deck-aaae0001')).toContainText('Original3');
  await expect(host.getByTestId('decks-legend')).toHaveText('Talie · 1 wybrana');
  // The last picked edition cannot be switched off, and an edition without a file cannot be picked
  await expect(host.getByTestId('deck-aaae0001').locator('input')).toBeDisabled();
  await expect(host.getByTestId('deck-aaae0008').locator('input')).toBeDisabled();
  await expect(host.getByTestId('deck-aaae0008')).toContainText('brak pliku');
  await expect(host.getByTestId('decks-summary')).toHaveText('3 karty w talii · 2 pominięte');

  await host.getByTestId('deck-aaae0002').locator('input').click();
  await expect(host.getByTestId('decks-legend')).toHaveText('Talie · 2 wybrane');
  // The shared track counts once; rows without a link or a year are counted
  await expect(host.getByTestId('decks-summary')).toHaveText('4 karty w talii · 4 pominięte');

  await host.reload();
  await expect(host.getByTestId('decks-legend')).toHaveText('Talie · 2 wybrane');
  await host.getByTestId('deck-aaae0001').locator('input').click();
  await expect(host.getByTestId('decks-legend')).toHaveText('Talie · 1 wybrana');
  await expect(host.getByTestId('deck-aaae0002').locator('input')).toBeDisabled();
});

test('a phone never gets the deck API', async ({ page, party }) => {
  await party.openHost();
  await page.goto('/');
  expect((await page.request.get('/api/host/decks')).status()).toBe(403);
});
