import { expect, test } from './support';

test(
  'the host chooses collections, sees the deck size and the choice survives a reload',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const host = await party.openHost();
    const collections = host.getByTestId('collections');
    await expect(collections.locator('button[data-testid^="collection-aaae"]')).toHaveCount(3);
    await expect(host.getByTestId('collection-aaae0001')).toContainText('Original3 piosenki');
    await expect(host.getByTestId('collection-aaae0001')).toHaveAttribute('aria-pressed', 'true');
    await expect(
      collections.getByRole('group', { name: 'Rok z pliku' }).getByTestId('collection-aaae0004'),
    ).toBeVisible();
    await expect(
      collections.getByRole('group', { name: 'Rok ze Spotify' }).getByTestId('collection-aaae0002'),
    ).toBeVisible();
    await expect(host.getByTestId('collection-info-printed')).toHaveAttribute('title', /z pliku CSV/);
    await expect(host.getByTestId('collection-info-other')).toHaveAttribute('title', /rok: Spotify/i);
    await expect(host.getByTestId('collection-aaae0008')).toHaveCount(0);
    await expect(host.getByTestId('collections-summary')).toHaveText('1 kolekcja · 3 piosenki');

    await host.getByTestId('collection-aaae0002').click();
    await expect(host.getByTestId('collections-summary')).toHaveText('2 kolekcje · 4 piosenki');

    await host.reload();
    await expect(host.getByTestId('collections-summary')).toHaveText('2 kolekcje · 4 piosenki');
    await host.getByTestId('collection-aaae0001').click();
    await expect(host.getByTestId('collections-summary')).toHaveText('1 kolekcja · 2 piosenki');
    await host.getByTestId('collection-aaae0002').click();
    await expect(host.getByTestId('collections-summary')).toHaveText('0 kolekcji · 0 piosenek');
    await expect(host.getByTestId('start-game')).toBeDisabled();
    await expect(host.getByTestId('start-missing')).toContainText('wybranej kolekcji');
  },
);
