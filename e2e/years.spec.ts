import { expect, test } from './support';

const KOMBI = 'BBBBBBBBBBBBBBBBBBBBB1';

test(
  'the host checks the original years in the settings, and finds the unsure ones on the song list',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    await tv.getByTestId('settings-open').click();
    await expect(tv.getByTestId('years-progress')).toHaveText('Sprawdzono 0 z 13 piosenek');
    await expect(tv.getByTestId('years-left')).toHaveText('Do sprawdzenia: 13');
    await expect(tv.getByTestId('years-percent')).toHaveText('0%');
    await expect(tv.getByTestId('years-unsure')).toHaveText('Niepewne · 0 z 0');

    await tv.getByTestId('year-check').click();
    await expect(tv.getByTestId('year-check')).toBeDisabled();
    await expect(tv.getByTestId('years-progress')).toHaveText('Sprawdzono 13 z 13 piosenek');
    await expect(tv.getByTestId('years-left')).toHaveText('Do sprawdzenia: 0');
    await expect(tv.getByTestId('years-percent')).toHaveText('100%');
    await expect(tv.getByTestId('year-check')).toBeEnabled();
    await expect(tv.getByTestId('years-unsure')).toHaveText('Niepewne · 12 z 13');
    await expect(tv.getByTestId('unsure-list')).toHaveCount(0);

    await tv.getByTestId('years-show-unsure').click();
    const songs = tv.getByTestId('songs');
    await expect(songs.getByRole('tooltip')).toHaveCount(0);
    await songs.getByRole('button', { name: 'Jak działa sprawdzanie lat' }).hover();
    await expect(songs.getByRole('tooltip')).toContainText('MusicBrainz');
    await expect(songs.getByRole('radio', { name: /Niepewne/ })).toBeChecked();
    const rows = songs.getByTestId('song-row');
    await expect(songs.getByTestId('songs-collection')).toHaveValue('all');
    await expect(rows).toHaveCount(12);
    await expect(rows.getByTestId('song-source')).toHaveText(Array.from({ length: 12 }, () => 'niepewny'));
    await expect(
      rows.filter({ hasText: 'Słodkiego miłego życia' }).getByRole('button', { name: '1990 · MusicBrainz' }),
    ).toBeVisible();
    await expect(rows.first().getByTestId('song-year-choice')).toContainText('MusicBrainz: brak');
    await expect(songs.getByTestId('year-check-progress')).toHaveCount(0);

    await songs.getByTestId('songs-close').click();
    await expect(tv.getByTestId('lobby-settings')).toBeVisible();
    const fixed = { title: 'Słodkiego miłego życia', artist: 'Kombi', year: 1983 };
    expect((await tv.request.put(`/api/host/songs/${KOMBI}`, { data: fixed })).status()).toBe(204);
    await tv.reload();
    await tv.getByTestId('settings-open').click();
    await expect(tv.getByTestId('years-progress')).toHaveText('Sprawdzono 13 z 13 piosenek');
    await expect(tv.getByTestId('years-unsure')).toHaveText('Niepewne · 11 z 13');
  },
);

test('the host checks one song from its row, and checks it again', { tag: '@desktop-only' }, async ({ party }) => {
  const tv = await party.openTv();
  await tv.getByTestId('settings-open').click();
  await tv.getByTestId('songs-open').click();
  const songs = tv.getByTestId('songs');
  await songs.getByTestId('songs-collection').selectOption('all');
  await songs.getByTestId('songs-search').fill('kombi słodkiego');
  const row = songs.getByTestId('song-row');
  await expect(row).toHaveCount(1);
  await expect(row.getByTestId('song-source')).toHaveText('');
  await expect(songs.getByTestId('year-check-progress')).toHaveCount(0);

  await row.getByRole('button', { name: 'Sprawdź rok: Słodkiego miłego życia' }).click();
  await expect(row.getByTestId('song-source')).toHaveText('Sprawdzam…');
  await expect(row.getByTestId('song-check')).toBeDisabled();
  await expect(songs.getByTestId('year-check-progress')).toContainText(
    'Sprawdzam rok (MusicBrainz) · gotowe: 0 · zostało: 1',
  );
  await expect(songs.getByTestId('years-stop')).toBeVisible();

  await expect(row.getByTestId('song-source')).toHaveText('niepewny');
  await expect(songs.getByTestId('year-check-progress')).toHaveCount(0);
  await expect(songs.getByRole('radio', { name: /Niepewne/ })).toContainText('1');
  await expect(row.getByTestId('song-check')).toHaveText('Ponów');
  await row.getByTestId('song-check').click();
  await expect(row.getByTestId('song-source')).toHaveText('Sprawdzam…');
  await expect(row.getByTestId('song-source')).toHaveText('niepewny');
});

test(
  'the host checks the years of the ticked songs; nothing is checked before',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    const checks: string[] = [];
    tv.on('request', (req) => req.url().includes('/api/host/years/check') && checks.push(req.postData() ?? ''));
    await tv.getByTestId('settings-open').click();
    await tv.getByTestId('songs-open').click();
    const songs = tv.getByTestId('songs');
    await songs.getByTestId('songs-collection').selectOption('all');
    await songs.getByTestId('songs-search').fill('kombi');
    const rows = songs.getByTestId('song-row');
    await expect(rows).toHaveCount(2);
    expect(checks).toEqual([]);

    await songs.getByTestId('songs-select-all').check();
    await expect(songs.getByTestId('songs-selected')).toHaveText('2 zaznaczone');
    await songs.getByTestId('songs-check-years').click();
    await expect(rows.filter({ hasText: 'Słodkiego miłego życia' }).getByTestId('song-source')).toHaveText('niepewny');
    expect(checks).toHaveLength(1);
  },
);

test(
  'a song whose year MusicBrainz confirms shows as checked, with no warning',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    await tv.getByTestId('settings-open').click();
    await tv.getByTestId('songs-open').click();
    const songs = tv.getByTestId('songs');
    await songs.getByTestId('songs-collection').selectOption('all');
    await songs.getByTestId('songs-search').fill('autobiografia');
    const row = songs.getByTestId('song-row');
    await expect(row).toHaveCount(1);
    await expect(row.getByTestId('song-source')).toHaveText('');
    await row.getByTestId('song-check').click();
    await expect(row.getByTestId('song-source')).toHaveText('auto confirm');
    await expect(row.getByTestId('song-check')).toHaveCount(0);
    await expect(songs.getByRole('radio', { name: /Niepewne/ })).toContainText('0');
  },
);

test(
  'the host checks one Collection from the song list, and the check takes only its songs',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    await tv.getByTestId('settings-open').click();
    await tv.getByTestId('songs-open').click();
    const songs = tv.getByTestId('songs');
    const check = songs.getByTestId('songs-check-collection');
    await songs.getByTestId('songs-collection').selectOption('all');
    await expect(check).toHaveText('Sprawdź lata (13)');
    await songs.getByTestId('songs-collection').selectOption('fx-sunny');
    await expect(check).toHaveText('Sprawdź lata (10)');
    await songs.getByTestId('songs-search').fill('autobiografia');
    const row = songs.getByTestId('song-row');
    await expect(row).toHaveCount(1);
    await expect(row.getByTestId('song-source')).toHaveText('');

    await check.click();
    await expect(songs.getByTestId('year-check-progress')).toContainText('Sprawdzam rok');
    await expect(row.getByTestId('song-source')).toHaveText('auto confirm');
    await expect(songs.getByTestId('year-check-progress')).toHaveCount(0);
    await expect(check).toHaveCount(0);

    await songs.getByTestId('songs-collection').selectOption('all');
    await expect(check).toHaveText('Sprawdź lata (3)');
    await songs.getByTestId('songs-close').click();
    await expect(tv.getByTestId('years-left')).toHaveText('Do sprawdzenia: 3');
  },
);

test.describe('with an AI key', () => {
  test.use({ aiLimit: 1 });

  test(
    'AI agrees with MusicBrainz, so the song gets the new year; the next check stops at the limit of AI questions',
    { tag: '@desktop-only' },
    async ({ party }) => {
      const tv = await party.openTv();
      await tv.getByTestId('settings-open').click();
      await tv.getByTestId('songs-open').click();
      const songs = tv.getByTestId('songs');
      await songs.getByTestId('songs-collection').selectOption('all');
      await songs.getByTestId('songs-search').fill('kombi słodkiego');
      const row = songs.getByTestId('song-row');
      await expect(row).toHaveCount(1);
      await expect(row).toContainText('1984');
      await row.getByTestId('song-check').click();
      await expect(row.getByTestId('song-source')).toHaveText('auto confirm');
      await expect(row).toContainText('1990');
      await expect(row).not.toContainText('1984');

      await songs.getByTestId('songs-close').click();
      await expect(tv.getByTestId('years-stopped')).toHaveCount(0);
      await tv.getByTestId('year-check').click();
      await expect(tv.getByTestId('years-stopped')).toContainText('limit pytań do AI');
      await expect(tv.getByTestId('year-check')).toBeEnabled();
    },
  );

  test(
    'the host chooses the AI year with one click, and the song is still confirmed after a reload',
    { tag: '@desktop-only' },
    async ({ party }) => {
      const tv = await party.openTv();
      const songs = tv.getByTestId('songs');
      const row = songs.getByTestId('song-row');

      const openSong = async (): Promise<void> => {
        await tv.getByTestId('settings-open').click();
        await tv.getByTestId('songs-open').click();
        await songs.getByTestId('songs-collection').selectOption('all');
        await songs.getByTestId('songs-search').fill('całuj mnie');
        await expect(row).toHaveCount(1);
      };

      await openSong();
      await row.getByTestId('song-check').click();
      await expect(row.getByTestId('song-source')).toHaveText('niepewny');
      await songs.getByRole('radio', { name: /Niepewne/ }).click();
      await expect(row.getByTestId('song-year')).toHaveText('1986');
      await expect(row.getByTestId('song-year-choice').getByRole('button')).toHaveText([
        'Zostaw 1986 · CSV',
        '1988 · MusicBrainz',
        '1985 · AI',
        'Wpisz rok',
      ]);
      await row.getByRole('button', { name: '1985 · AI' }).click();
      await expect(row).toHaveCount(0);
      await expect(songs.getByTestId('songs-collection')).toBeFocused();
      await expect(songs.getByRole('radio', { name: /Niepewne/ })).toContainText('0');

      await tv.reload();
      await openSong();
      await expect(row.getByTestId('song-year')).toHaveText('1985');
      await expect(row.getByTestId('song-source')).toHaveText('potwierdzony');
      await expect(row.getByTestId('song-year-choice')).toHaveCount(0);
    },
  );

  test(
    'the host checks the year in the song editor, and takes a year that came back',
    { tag: '@desktop-only' },
    async ({ party }) => {
      const tv = await party.openTv();
      await tv.getByTestId('settings-open').click();
      await tv.getByTestId('songs-open').click();
      const songs = tv.getByTestId('songs');
      await songs.getByTestId('songs-collection').selectOption('all');
      await songs.getByTestId('song-row').filter({ hasText: 'Całuj mnie' }).getByTestId('song-edit').click();
      const dialog = tv.getByTestId('song-edit-dialog');
      await dialog.getByTestId('song-check').click();
      await expect(dialog.getByTestId('song-edit-status')).toHaveText('niepewny');
      await expect(dialog.getByRole('button', { name: '1988 · MusicBrainz' })).toBeVisible();
      await dialog.getByRole('button', { name: '1985 · AI' }).click();
      await expect(dialog.getByTestId('song-edit-year')).toHaveValue('1985');
    },
  );
});
