import { expect, test } from './support';

test('a typed year is saved with the new title, and the warning goes', { tag: '@desktop-only' }, async ({ party }) => {
  const tv = await party.openTv();
  await tv.getByTestId('settings-open').click();
  await tv.getByTestId('songs-open').click();
  const songs = tv.getByTestId('songs');
  await songs.getByTestId('songs-collection').selectOption('all');
  await songs.getByTestId('songs-search').fill('kombi słodkiego');
  const row = songs.getByTestId('song-row');
  await expect(row).toHaveCount(1);
  await row.getByTestId('song-check').click();
  await expect(row.getByTestId('song-source')).toHaveText('niepewny');

  await row.getByTestId('song-type-year').click();
  const dialog = tv.getByTestId('song-edit-dialog');
  await expect(dialog.getByRole('heading', { name: 'Edytuj piosenkę' })).toBeVisible();
  await expect(dialog.getByTestId('song-edit-status')).toHaveText('niepewny');
  await expect(dialog.getByRole('button', { name: 'Zostaw 1984 · CSV' })).toBeVisible();
  await expect(dialog.getByLabel('Tytuł')).toHaveValue('Słodkiego miłego życia');

  await dialog.getByLabel('Tytuł').fill('Słodkiego miłego życia (wersja)');
  await dialog.getByRole('button', { name: '1990 · MusicBrainz' }).click();
  await expect(dialog.getByTestId('song-edit-status')).toHaveText('potwierdzony');
  await expect(dialog.getByTestId('song-edit-year')).toHaveValue('1990');
  await dialog.getByTestId('song-edit-save').click();

  await expect(dialog).toHaveCount(0);
  await expect(row.getByTestId('song-year')).toHaveText('1990');
  await expect(row.getByTestId('song-source')).toHaveText('potwierdzony');
  await expect(row).toContainText('Słodkiego miłego życia (wersja)');
  await expect(songs.getByRole('radio', { name: /Niepewne/ })).not.toContainText('1');
});
