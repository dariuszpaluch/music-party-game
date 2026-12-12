import { expect, test } from './support';

const KOMBI = 'BBBBBBBBBBBBBBBBBBBBB1';

test(
  'the host checks the original years in the settings, and finds the unsure ones on the song list',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const host = await party.openHost();
    await host.getByTestId('settings-open').click();
    // The fixture editions have one track without a printed year
    await expect(host.getByTestId('years-progress')).toHaveText('Sprawdzono 0 z 1 piosenki');
    await expect(host.getByTestId('years-percent')).toHaveText('0%');
    await expect(host.getByTestId('years-unsure')).toHaveText('Niepewne · 0 z 0');

    await host.getByTestId('years-check').click();
    await expect(host.getByTestId('years-check')).toBeDisabled();
    await expect(host.getByTestId('years-progress')).toHaveText('Sprawdzono 1 z 1 piosenki');
    await expect(host.getByTestId('years-percent')).toHaveText('100%');
    await expect(host.getByTestId('years-check')).toBeEnabled();
    await expect(host.getByTestId('years-unsure')).toHaveText('Niepewne · 1 z 1');
    // The unsure years are not listed in the settings: the song list shows them on its "Niepewne" tab
    await expect(host.getByTestId('unsure-list')).toHaveCount(0);

    await host.getByTestId('years-show-unsure').click();
    const songs = host.getByTestId('songs');
    await expect(songs.getByRole('radio', { name: /Niepewne/ })).toBeChecked();
    const rows = songs.getByTestId('song-row');
    // Deck "Wybrane talie" is Original: the unsure song is in another deck, so look at all of them
    await songs.getByTestId('songs-deck').selectOption('all');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('Słodkiego miłego życia');
    await expect(rows.first().getByTestId('song-source')).toHaveText('niepewny');
    await expect(songs.getByTestId('years-progress')).toHaveText(
      '1 z 1 sprawdzonych · 1 niepewny · karty z nadrukiem nie są sprawdzane',
    );
    await expect(songs.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');

    // "Wróć" goes back to the settings; a year fixed by hand leaves the Niepewne tab and is saved
    await songs.getByTestId('songs-close').click();
    await expect(host.getByTestId('lobby-settings')).toBeVisible();
    expect((await host.request.post(`/api/host/years/${KOMBI}`, { data: { year: 1983 } })).status()).toBe(200);
    await host.reload();
    await host.getByTestId('settings-open').click();
    await expect(host.getByTestId('years-progress')).toHaveText('Sprawdzono 1 z 1 piosenki');
    await expect(host.getByTestId('years-unsure')).toHaveText('Niepewne · 0 z 1');
  },
);

test('the host checks one song from its row, and checks it again', { tag: '@desktop-only' }, async ({ party }) => {
  const host = await party.openHost();
  await host.getByTestId('settings-open').click();
  await host.getByTestId('songs-open').click();
  const songs = host.getByTestId('songs');
  await songs.getByTestId('songs-deck').selectOption('all');
  await songs.getByTestId('songs-search').fill('kombi słodkiego');
  const row = songs.getByTestId('song-row');
  await expect(row).toHaveCount(1);
  await expect(row.getByTestId('song-source')).toHaveText('Spotify · nie sprawdzono');
  await expect(songs.getByTestId('years-progress')).toContainText('0 z 1 sprawdzonych');

  // The fake MusicBrainz answers after a pause: the row shows the check, the band the song and "Zatrzymaj"
  await row.getByRole('button', { name: 'Sprawdź rok: Słodkiego miłego życia' }).click();
  await expect(row.getByTestId('song-source')).toHaveText('Sprawdzam…');
  await expect(row.getByTestId('song-check')).toBeDisabled();
  await expect(songs.getByTestId('years-running')).toHaveText('Sprawdzam: Słodkiego miłego życia - Kombi');
  await expect(songs.getByTestId('years-stop')).toBeVisible();

  // The fake finds nothing, so the year is unsure and the row offers "Ponów"
  await expect(row.getByTestId('song-source')).toHaveText('niepewny');
  await expect(songs.getByTestId('years-check-all')).toBeVisible();
  await expect(songs.getByTestId('years-progress')).toContainText('1 z 1 sprawdzonych · 1 niepewny');
  await expect(songs.getByRole('radio', { name: /Niepewne/ })).toContainText('1');
  await expect(row.getByTestId('song-check')).toHaveText('Ponów');
  await row.getByTestId('song-check').click();
  await expect(row.getByTestId('song-source')).toHaveText('Sprawdzam…');
  await expect(row.getByTestId('song-source')).toHaveText('niepewny');

  // The pencil and the chip wait for the song editor
  await expect(row.getByTestId('song-edit')).toBeDisabled();
});
