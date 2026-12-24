import { expect, test } from './support';

const OLDIES_YEARS = { AAAAAAAAAAAAAAAAAAAAA1: 1973, AAAAAAAAAAAAAAAAAAAAA2: 1985, AAAAAAAAAAAAAAAAAAAAA3: 1980 };

test(
  'a collection gets a check on its cover after the Song list closes, once every song has a confirmed year',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    const mark = tv.getByTestId('collection-fx-oldies').getByRole('img', { name: 'Wszystkie lata potwierdzone' });
    await expect(tv.getByTestId('collection-fx-oldies')).toBeVisible();
    await expect(mark).toHaveCount(0);

    await tv.getByTestId('songs-open-lobby').click();
    const statuses = await tv.evaluate(
      (years) =>
        Promise.all(
          Object.entries(years).map(([id, year]) =>
            fetch(`/api/host/songs/${id}/year`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ year }),
            }).then(({ ok }) => ok),
          ),
        ),
      OLDIES_YEARS,
    );
    expect(statuses).toEqual([true, true, true]);
    await tv.getByTestId('songs-close').click();

    await expect(mark).toBeVisible();
    await expect(tv.getByTestId('collection-fx-mixed').getByRole('img')).toHaveCount(0);
  },
);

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
