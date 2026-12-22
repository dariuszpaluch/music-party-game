import { expect, test } from './support';

test(
  'the host chooses collections, sees the deck size and the choice survives a reload',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    const collections = tv.getByTestId('collections');
    await expect(collections.locator('button[data-testid^="collection-fx-"]')).toHaveCount(3);
    await expect(tv.getByTestId('collection-fx-oldies')).toContainText('Oldies3 piosenki');
    await expect(tv.getByTestId('collection-fx-oldies')).toHaveAttribute('aria-pressed', 'true');
    await expect(
      collections.getByRole('group', { name: 'Kolekcje' }).locator('button[data-testid^="collection-fx-"]'),
    ).toHaveText([/^Oldies/, /^Mixed/, /^Sunny Days/]);
    await expect(collections.getByRole('group')).toHaveCount(1);
    await expect(tv.getByTestId('collection-sim-big-1')).toHaveCount(0);
    await expect(tv.getByTestId('collections-summary')).toHaveText('1 kolekcja · 3 piosenki');

    await tv.getByTestId('collection-fx-mixed').click();
    await expect(tv.getByTestId('collections-summary')).toHaveText('2 kolekcje · 4 piosenki');

    await tv.reload();
    await expect(tv.getByTestId('collections-summary')).toHaveText('2 kolekcje · 4 piosenki');
    await tv.getByTestId('collection-fx-oldies').click();
    await expect(tv.getByTestId('collections-summary')).toHaveText('1 kolekcja · 2 piosenki');
    await tv.getByTestId('collection-fx-mixed').click();
    await expect(tv.getByTestId('collections-summary')).toHaveText('0 kolekcji · 0 piosenek');
    await expect(tv.getByTestId('start-game')).toBeDisabled();
    await expect(tv.getByTestId('start-missing')).toContainText('wybranej kolekcji');
  },
);
