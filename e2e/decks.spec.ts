import { expect, test } from './support';

test(
  'the host picks editions, sees the deck size and the choice survives a reload',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const host = await party.openHost();
    const decks = host.getByTestId('decks');
    // Only the 3 editions with a file are shown, in two groups by where the year comes from
    await expect(decks.locator('button[data-testid^="deck-aaae"]')).toHaveCount(3);
    await expect(host.getByTestId('deck-aaae0001')).toContainText('Original3 piosenki');
    await expect(host.getByTestId('deck-aaae0001')).toHaveAttribute('aria-pressed', 'true');
    await expect(
      decks.getByRole('group', { name: 'Talie z rokiem na karcie' }).getByTestId('deck-aaae0004'),
    ).toBeVisible();
    await expect(
      decks.getByRole('group', { name: 'Talie z rokiem ze Spotify' }).getByTestId('deck-aaae0002'),
    ).toBeVisible();
    // The info icon of each group says where the data comes from
    await expect(host.getByTestId('deck-info-printed')).toHaveAttribute('title', /wydrukowany na karcie/);
    await expect(host.getByTestId('deck-info-other')).toHaveAttribute('title', /rok: Spotify/i);
    await expect(host.getByTestId('deck-aaae0008')).toHaveCount(0);
    await expect(host.getByTestId('decks-summary')).toHaveText('1 talia · 3 piosenki');

    await host.getByTestId('deck-aaae0002').click();
    // The shared track counts once
    await expect(host.getByTestId('decks-summary')).toHaveText('2 talie · 4 piosenki');

    await host.reload();
    await expect(host.getByTestId('decks-summary')).toHaveText('2 talie · 4 piosenki');
    await host.getByTestId('deck-aaae0001').click();
    await expect(host.getByTestId('decks-summary')).toHaveText('1 talia · 2 piosenki');
    // The last one can be switched off too; then Start is off and says what is missing
    await host.getByTestId('deck-aaae0002').click();
    await expect(host.getByTestId('decks-summary')).toHaveText('0 talii · 0 piosenek');
    await expect(host.getByTestId('start-game')).toBeDisabled();
    await expect(host.getByTestId('start-missing')).toContainText('wybranej talii');
  },
);
