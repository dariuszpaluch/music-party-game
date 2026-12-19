import { expect, test } from './support';

test(
  'the host chooses collections, sees the deck size and the choice survives a reload',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    const collections = tv.getByTestId('collections');
    await expect(collections.locator('button[data-testid^="collection-aaae"]')).toHaveCount(3);
    await expect(tv.getByTestId('collection-aaae0001')).toContainText('Original3 piosenki');
    await expect(tv.getByTestId('collection-aaae0001')).toHaveAttribute('aria-pressed', 'true');
    await expect(
      collections.getByRole('group', { name: 'Rok z pliku' }).getByTestId('collection-aaae0004'),
    ).toBeVisible();
    await expect(
      collections.getByRole('group', { name: 'Rok ze Spotify' }).getByTestId('collection-aaae0002'),
    ).toBeVisible();
    await expect(tv.getByTestId('collection-info-printed')).toHaveAttribute('title', /z pliku CSV/);
    await expect(tv.getByTestId('collection-info-other')).toHaveAttribute('title', /rok: Spotify/i);
    await expect(tv.getByTestId('collection-aaae0008')).toHaveCount(0);
    await expect(tv.getByTestId('collections-summary')).toHaveText('1 kolekcja · 3 piosenki');

    await tv.getByTestId('collection-aaae0002').click();
    await expect(tv.getByTestId('collections-summary')).toHaveText('2 kolekcje · 4 piosenki');

    await tv.reload();
    await expect(tv.getByTestId('collections-summary')).toHaveText('2 kolekcje · 4 piosenki');
    await tv.getByTestId('collection-aaae0001').click();
    await expect(tv.getByTestId('collections-summary')).toHaveText('1 kolekcja · 2 piosenki');
    await tv.getByTestId('collection-aaae0002').click();
    await expect(tv.getByTestId('collections-summary')).toHaveText('0 kolekcji · 0 piosenek');
    await expect(tv.getByTestId('start-game')).toBeDisabled();
    await expect(tv.getByTestId('start-missing')).toContainText('wybranej kolekcji');
  },
);
