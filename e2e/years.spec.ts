import type { YearsStatus } from '../src/shared/years';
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
    await expect(tv.getByTestId('years-unsure')).toHaveText('Niepewne · 0 z 13');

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
  const again = row.getByRole('button', { name: 'Sprawdź ponownie rok: Słodkiego miłego życia' });
  await expect(again).toHaveCSS('width', '44px');
  await expect(again).toHaveCSS('height', '44px');
  await again.click();
  await expect(row.getByTestId('song-source')).toHaveText('Sprawdzam…');
  await expect(row.getByTestId('song-source')).toHaveText('niepewny');
});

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

for (const { lang, busy, stop } of [
  { lang: 'PL', busy: 'MusicBrainz jest zajęty', stop: 'Zatrzymaj' },
  { lang: 'EN', busy: 'MusicBrainz is busy', stop: 'Stop' },
]) {
  test(
    `the longest progress of a check fits in the corner of the song list at 1280x720 (${lang})`,
    { tag: '@desktop-only' },
    async ({ party }) => {
      const tv = await party.openTv();
      await tv.setViewportSize({ width: 1280, height: 720 });
      await tv.route('**/api/host/years', async (route) => {
        const response = await route.fetch();
        const status: YearsStatus = await response.json();
        const job: YearsStatus['job'] = {
          ...status.job,
          running: true,
          providers: { musicBrainz: { state: 'retrying', current: null }, ai: { state: 'idle', current: null } },
          reachedAiLimit: 100,
          run: { done: 1234, left: 1234 },
        };
        await route.fulfill({ response, json: { ...status, job, ai: 'on' } });
      });
      await tv.getByTestId('settings-open').click();
      await tv.getByRole('radio', { name: lang, exact: true }).click();
      await tv.getByTestId('songs-open').click();
      const songs = tv.getByTestId('songs');
      const progress = songs.getByTestId('year-check-progress');
      await expect(progress).toContainText(busy);
      await expect(progress.getByTestId('year-check-ai-idle')).toBeVisible();
      await progress.screenshot({ path: test.info().outputPath(`progress-${lang}.png`) });
      await expect(songs.getByTestId('years-stop')).toHaveText(stop);
      await expect(progress).toBeInViewport({ ratio: 1 });
      expect(await songs.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(false);
      expect(await progress.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(false);
      const count = (await songs.getByTestId('songs-count').boundingBox())!;
      const corner = (await progress.boundingBox())!;
      expect(count.height, 'the count stays on one line').toBeLessThan(30);
      expect(corner.x).toBeGreaterThan(count.x + count.width);
    },
  );
}

test.describe('with an AI key', () => {
  test.use({ aiLimit: 1 });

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
      await expect(row.getByTestId('song-year')).toHaveText('1988');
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
});
