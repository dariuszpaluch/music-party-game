import type { Page } from '@playwright/test';

import { expect, test } from './support';

const openEditor = async (tv: Page, from: 'pencil' | 'chip' = 'chip') => {
  await tv.getByTestId('settings-open').click();
  await tv.getByTestId('songs-open').click();
  const songs = tv.getByTestId('songs');
  await songs.getByTestId('songs-collection').selectOption('all');
  await songs.getByTestId('songs-search').fill('kombi słodkiego');
  const row = songs.getByTestId('song-row');
  await expect(row).toHaveCount(1);
  await row.getByTestId('song-check').click();
  await expect(row.getByTestId('song-source')).toHaveText('niepewny');
  await row.getByTestId(from === 'chip' ? 'song-source' : 'song-edit').click();

  return { songs, row, dialog: tv.getByTestId('song-edit-dialog') };
};

test(
  'a year in conflict cannot be saved by mistake: the MusicBrainz year settles it',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    const { songs, row, dialog } = await openEditor(tv);
    await expect(dialog.getByRole('heading', { name: 'Edytuj piosenkę' })).toBeVisible();
    await expect(dialog.getByTestId('song-edit-status')).toHaveText('konflikt');
    await expect(dialog.getByTestId('song-edit-reason')).toContainText('Kolekcja 1984, MusicBrainz 1990');
    await expect(dialog.getByLabel('Tytuł')).toHaveValue('Słodkiego miłego życia');

    await dialog.getByLabel('Tytuł').fill('Słodkiego miłego życia (wersja)');
    await dialog.getByTestId('song-edit-save').click();
    await expect(dialog.getByTestId('song-edit-blocked')).toContainText(
      'Nie można zapisać: rok ma konflikt. Wybierz rok z MusicBrainz albo zaznacz „Potwierdź dane”.',
    );
    await expect(dialog.getByTestId('song-edit-save')).toBeDisabled();
    await expect(dialog.getByTestId('song-edit-year')).toHaveAttribute('aria-invalid', 'true');

    await dialog.getByRole('button', { name: 'Użyj roku 1990 (MusicBrainz)' }).click();
    await expect(dialog.getByTestId('song-edit-blocked')).toHaveCount(0);
    await expect(dialog.getByTestId('song-edit-status')).toHaveText('MusicBrainz');
    await expect(dialog.getByTestId('song-edit-year')).toHaveValue('1990');
    await dialog.getByTestId('song-edit-save').click();

    await expect(dialog).toHaveCount(0);
    await expect(row.getByTestId('song-year')).toHaveText('1990');
    await expect(row.getByTestId('song-source')).toHaveText('MusicBrainz');
    await expect(row).toContainText('Słodkiego miłego życia (wersja)');
    await expect(songs.getByRole('radio', { name: /Niepewne/ })).not.toContainText('1');
  },
);

test(
  '"Potwierdź dane" settles a conflict and the year is saved as confirmed',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    const { row, dialog } = await openEditor(tv, 'pencil');
    await dialog.getByTestId('song-edit-save').click();
    await expect(dialog.getByTestId('song-edit-blocked')).toBeVisible();
    await dialog.getByLabel('Potwierdź dane').check();
    await expect(dialog.getByTestId('song-edit-blocked')).toHaveCount(0);
    await expect(dialog.getByTestId('song-edit-status')).toHaveText('ustawiony ręcznie');
    await dialog.getByTestId('song-edit-save').click();
    await expect(dialog).toHaveCount(0);
    await expect(row.getByTestId('song-year')).toHaveText('1984');
    await expect(row.getByTestId('song-source')).toHaveText('ustawiony ręcznie');
  },
);

test(
  'Anuluj leaves the song as it was (the input checks are in the Jest test of the editor)',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    const { row, dialog } = await openEditor(tv);
    await dialog.getByTestId('song-edit-year').fill('1850');
    await dialog.getByTestId('song-edit-cancel').click();
    await expect(dialog).toHaveCount(0);
    await expect(row.getByTestId('song-source')).toHaveText('niepewny');
  },
);

test(
  'the editor plays and stops the preview, and the cover record spins meanwhile',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    await tv.getByTestId('spotify-connect').click();
    await expect(tv.getByTestId('spotify-state')).toHaveText('Spotify');
    const picked = tv.waitForResponse((res) => res.url().endsWith('/api/host/music/speaker'));
    await tv.getByTestId('speaker').selectOption({ label: 'Sonos Salon' });
    await picked;
    const { dialog } = await openEditor(tv);
    const cover = dialog.getByTestId('song-edit-cover');
    await expect(cover).toHaveAttribute('data-spinning', 'false');
    await dialog.getByRole('button', { name: 'Odsłuchaj' }).click();
    await expect(cover).toHaveAttribute('data-spinning', 'true');
    await dialog.getByRole('button', { name: 'Zatrzymaj odsłuch' }).click();
    await expect(cover).toHaveAttribute('data-spinning', 'false');
  },
);
