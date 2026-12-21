import type { Page } from '@playwright/test';

import { expect, test } from './support';

const openSong = async (tv: Page) => {
  await tv.getByTestId('settings-open').click();
  await tv.getByTestId('songs-open').click();
  const songs = tv.getByTestId('songs');
  await songs.getByTestId('songs-collection').selectOption('all');
  await songs.getByTestId('songs-search').fill('kombi słodkiego');
  const row = songs.getByTestId('song-row');
  await expect(row).toHaveCount(1);
  await row.getByTestId('song-check').click();
  await expect(row.getByTestId('song-source')).toHaveText('MusicBrainz: 1990');

  return { songs, row, dialog: tv.getByTestId('song-edit-dialog') };
};

const openEditor = async (tv: Page, from: 'warning' | 'pencil' = 'warning') => {
  const opened = await openSong(tv);

  if (from === 'warning') {
    await opened.row.getByTestId('song-source').click();
    await opened.row.getByTestId('song-type-year').click();
  } else {
    await opened.row.getByTestId('song-edit').click();
  }

  return opened;
};

test(
  '"Zostaw" keeps the year of the CSV file: the warning goes and the year is confirmed',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    const { songs, row } = await openSong(tv);
    await row.getByTestId('song-source').click();
    await expect(row.getByTestId('song-year-choice')).toContainText('MusicBrainz podaje inny rok. Który zostawić?');
    await row.getByRole('button', { name: 'Zostaw 1984 · CSV' }).click();
    await expect(row.getByTestId('song-source')).toHaveText('z CSV · potwierdzony');
    await expect(row.getByTestId('song-year')).toHaveText('1984');
    await expect(row.getByTestId('song-check')).toHaveCount(0);
    await expect(songs.getByRole('radio', { name: /Niepewne/ })).not.toContainText('1');
  },
);

test('a typed year is saved with the new title, and the warning goes', { tag: '@desktop-only' }, async ({ party }) => {
  const tv = await party.openTv();
  const { songs, row, dialog } = await openEditor(tv);
  await expect(dialog.getByRole('heading', { name: 'Edytuj piosenkę' })).toBeVisible();
  await expect(dialog.getByTestId('song-edit-status')).toHaveText('inny rok w MusicBrainz');
  await expect(dialog.getByTestId('song-edit-reason')).toContainText('Kolekcja 1984, MusicBrainz 1990');
  await expect(dialog.getByLabel('Tytuł')).toHaveValue('Słodkiego miłego życia');

  await dialog.getByLabel('Tytuł').fill('Słodkiego miłego życia (wersja)');
  await dialog.getByRole('button', { name: 'Użyj roku 1990 (MusicBrainz)' }).click();
  await expect(dialog.getByTestId('song-edit-status')).toHaveText('ustawiony ręcznie');
  await expect(dialog.getByTestId('song-edit-year')).toHaveValue('1990');
  await dialog.getByTestId('song-edit-save').click();

  await expect(dialog).toHaveCount(0);
  await expect(row.getByTestId('song-year')).toHaveText('1990');
  await expect(row.getByTestId('song-source')).toHaveText('z CSV · potwierdzony');
  await expect(row).toContainText('Słodkiego miłego życia (wersja)');
  await expect(songs.getByRole('radio', { name: /Niepewne/ })).not.toContainText('1');
});

test(
  'Anuluj leaves the song as it was (the input checks are in the Jest test of the editor)',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    const { row, dialog } = await openEditor(tv);
    await dialog.getByTestId('song-edit-year').fill('1850');
    await dialog.getByTestId('song-edit-cancel').click();
    await expect(dialog).toHaveCount(0);
    await expect(row.getByTestId('song-source')).toHaveText('MusicBrainz: 1990');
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
    const { dialog } = await openEditor(tv, 'pencil');
    const cover = dialog.getByTestId('song-edit-cover');
    await expect(cover).toHaveAttribute('data-spinning', 'false');
    await dialog.getByRole('button', { name: 'Odsłuchaj' }).click();
    await expect(cover).toHaveAttribute('data-spinning', 'true');
    await dialog.getByRole('button', { name: 'Zatrzymaj odsłuch' }).click();
    await expect(cover).toHaveAttribute('data-spinning', 'false');
  },
);
