import type { Page } from '@playwright/test';

import { expect, test } from './support';

/** Opens the song list on all decks, checks the Kombi song (the fake MusicBrainz says 1990, the CSV 1984) and opens its editor. */
const openEditor = async (host: Page, from: 'pencil' | 'chip' = 'chip') => {
  await host.getByTestId('settings-open').click();
  await host.getByTestId('songs-open').click();
  const songs = host.getByTestId('songs');
  await songs.getByTestId('songs-deck').selectOption('all');
  await songs.getByTestId('songs-search').fill('kombi słodkiego');
  const row = songs.getByTestId('song-row');
  await expect(row).toHaveCount(1);
  await row.getByTestId('song-check').click();
  await expect(row.getByTestId('song-source')).toHaveText('niepewny');
  await row.getByTestId(from === 'chip' ? 'song-source' : 'song-edit').click();
  return { songs, row, dialog: host.getByTestId('song-edit-dialog') };
};

test(
  'a year in conflict cannot be saved by mistake: the MusicBrainz year settles it',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const host = await party.openHost();
    const { songs, row, dialog } = await openEditor(host);
    await expect(dialog.getByRole('heading', { name: 'Edytuj piosenkę' })).toBeVisible();
    await expect(dialog.getByTestId('song-edit-status')).toHaveText('konflikt');
    await expect(dialog.getByTestId('song-edit-reason')).toContainText('CSV 1984, MusicBrainz 1990');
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

    // The list reads the page again: the new text and the MusicBrainz year, no longer unsure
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
    const host = await party.openHost();
    const { row, dialog } = await openEditor(host, 'pencil');
    await dialog.getByTestId('song-edit-save').click();
    await expect(dialog.getByTestId('song-edit-blocked')).toBeVisible();
    await dialog.getByLabel('Rok potwierdzony').check();
    await expect(dialog.getByTestId('song-edit-blocked')).toHaveCount(0);
    await expect(dialog.getByTestId('song-edit-status')).toHaveText('potwierdzone');
    await dialog.getByTestId('song-edit-save').click();
    await expect(dialog).toHaveCount(0);
    await expect(row.getByTestId('song-year')).toHaveText('1984');
    await expect(row.getByTestId('song-source')).toHaveText('ręcznie');
  },
);

test(
  'the editor checks the text and the year, and Anuluj leaves the song as it was',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const host = await party.openHost();
    const { row, dialog } = await openEditor(host);
    await dialog.getByLabel('Wykonawca').fill('');
    await dialog.getByTestId('song-edit-save').click();
    await expect(dialog.getByTestId('song-edit-error')).toHaveText('Wpisz tytuł i wykonawcę.');
    await dialog.getByLabel('Wykonawca').fill('Kombi');
    await dialog.getByTestId('song-edit-year').fill('1850');
    await dialog.getByTestId('song-edit-save').click();
    await expect(dialog.getByTestId('song-edit-error')).toHaveText('Rok musi być liczbą od 1900 do 2100.');
    await dialog.getByTestId('song-edit-cancel').click();
    await expect(dialog).toHaveCount(0);
    await expect(row.getByTestId('song-source')).toHaveText('niepewny');
  },
);

test(
  'the editor plays and stops the preview, and the cover record spins meanwhile',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const host = await party.openHost();
    await host.getByTestId('spotify-connect').click();
    await expect(host.getByTestId('spotify-state')).toHaveText('Spotify');
    const picked = host.waitForResponse((res) => res.url().endsWith('/api/host/music/speaker'));
    await host.getByTestId('speaker').selectOption({ label: 'Sonos Salon' });
    await picked;
    const { dialog } = await openEditor(host);
    const cover = dialog.getByTestId('song-edit-cover');
    await expect(cover).toHaveAttribute('data-spinning', 'false');
    await dialog.getByRole('button', { name: 'Odsłuchaj' }).click();
    await expect(cover).toHaveAttribute('data-spinning', 'true');
    await dialog.getByRole('button', { name: 'Zatrzymaj odsłuch' }).click();
    await expect(cover).toHaveAttribute('data-spinning', 'false');
  },
);
