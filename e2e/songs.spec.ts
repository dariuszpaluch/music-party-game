import { expect, startGame, test } from './support';
import { setUpTable } from './table';

test(
  'the host searches and filters the song list, and switches songs on and off',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const host = await party.openHost();
    await host.getByTestId('settings-open').click();
    await host.getByTestId('songs-open').click();
    const songs = host.getByTestId('songs');
    const rows = songs.getByTestId('song-row');

    // The picked deck (Original): 3 songs, by year, each with the source of its year
    await expect(rows).toHaveCount(3);
    await expect(rows.first()).toContainText('Bad, Bad Leroy Brown');
    await expect(rows.first().getByTestId('song-year')).toHaveText('1973');
    await expect(rows.first().getByTestId('song-source')).toHaveText('karta');
    await expect(songs.getByTestId('songs-count')).toHaveText('3 piosenki · 0 wyłączonych');
    // The "Niepewne" tab has a count and no rows before any check
    await expect(songs.getByRole('radio', { name: /Niepewne/ })).toContainText('0');

    // Search by artist (no accents needed), and the deck filter
    await songs.getByTestId('songs-search').fill('kombi');
    await expect(rows).toHaveCount(0);
    await songs.getByTestId('songs-deck').selectOption('all');
    await expect(rows).toHaveCount(2);
    await songs.getByTestId('songs-search').fill('');
    await expect(rows).toHaveCount(13);
    await songs.getByTestId('songs-deck').selectOption('aaae0004');
    await expect(rows).toHaveCount(10);
    await songs.getByTestId('songs-deck').selectOption('picked');

    // Switch the first song off: it stays in "all", moves to "off", and the count shows it
    await rows.first().getByTestId('song-switch').click();
    await expect(rows.first()).toHaveAttribute('data-off', 'true');
    await expect(songs.getByTestId('songs-count')).toHaveText('3 piosenki · 1 wyłączona');
    await songs.getByRole('radio', { name: 'Wyłączone' }).click();
    await expect(rows).toHaveCount(1);
    await songs.getByRole('radio', { name: 'Włączone' }).click();
    await expect(rows).toHaveCount(2);

    // The change is saved: it stays after a reload, and the settings show the count
    await host.reload();
    await host.getByTestId('settings-open').click();
    await expect(host.getByTestId('songs-open')).toContainText('1 wyłączona');
    await host.getByTestId('songs-open').click();
    await songs.getByRole('radio', { name: 'Wyłączone' }).click();
    await expect(rows).toHaveCount(1);
    await rows.first().getByTestId('song-switch').click();
    await expect(rows).toHaveCount(0);
    await songs.getByTestId('songs-close').click();
    await expect(host.getByTestId('songs-open')).toContainText('0 wyłączonych');
  },
);

test(
  'the song list opens in a running game: a switch applies, a preview does not play over the turn',
  { tag: '@desktop-only' },
  async ({ page, party }) => {
    const { host } = await setUpTable(party, page);
    await startGame(host);
    await host.getByTestId('game-settings-open').click();
    await host.getByTestId('songs-open').click();
    const songs = host.getByTestId('songs');
    const rows = songs.getByTestId('song-row');
    await expect(rows.first()).toBeVisible();
    await expect(rows.first().getByTestId('song-preview')).toBeDisabled();

    const saved = host.waitForResponse(
      (res) => /\/api\/host\/songs\/\w+$/.test(res.url()) && res.request().method() === 'POST',
    );
    await rows.last().getByTestId('song-switch').click();
    expect((await saved).status()).toBe(204);
    await expect(rows.last()).toHaveAttribute('data-off', 'true');
    // The turn goes on
    await songs.getByTestId('songs-close').click();
    await expect(host.getByTestId('game-settings')).toBeVisible();
    await expect(host.getByTestId('songs-open')).toContainText('1 wyłączona');
  },
);
