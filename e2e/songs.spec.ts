import { expect, startGame, test } from './support';
import { setUpTable } from './table';

test(
  'the host searches and filters the song list, and switches songs on and off',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    await tv.getByTestId('settings-open').click();
    await tv.getByTestId('songs-open').click();
    const songs = tv.getByTestId('songs');
    const rows = songs.getByTestId('song-row');

    await expect(rows).toHaveCount(3);
    await expect(rows.first()).toContainText('Bad, Bad Leroy Brown');
    await expect(rows.first().getByTestId('song-year')).toHaveText('1973');
    await expect(rows.first().getByTestId('song-source')).toHaveText('z karty');
    await expect(songs.getByTestId('songs-count')).toHaveText('3 piosenki · 0 wyłączonych');
    await expect(songs.getByRole('radio', { name: /Niepewne/ })).toContainText('0');

    await songs.getByTestId('songs-search').fill('kombi');
    await expect(rows).toHaveCount(0);
    await songs.getByTestId('songs-collection').selectOption('all');
    await expect(rows).toHaveCount(2);
    await songs.getByTestId('songs-search').fill('');
    await expect(rows).toHaveCount(13);
    await songs.getByTestId('songs-collection').selectOption('fx-sunny');
    await expect(rows).toHaveCount(10);
    await songs.getByTestId('songs-collection').selectOption('picked');

    await rows.first().getByTestId('song-switch').click();
    await expect(rows.first()).toHaveAttribute('data-off', 'true');
    await expect(songs.getByTestId('songs-count')).toHaveText('3 piosenki · 1 wyłączona');
    await songs.getByRole('radio', { name: 'Wyłączone' }).click();
    await expect(rows).toHaveCount(1);
    await songs.getByRole('radio', { name: 'Włączone' }).click();
    await expect(rows).toHaveCount(2);

    await tv.reload();
    await tv.getByTestId('settings-open').click();
    await expect(tv.getByTestId('songs-open')).toContainText('1 wyłączona');
    await tv.getByTestId('songs-open').click();
    await songs.getByRole('radio', { name: 'Wyłączone' }).click();
    await expect(rows).toHaveCount(1);
    await rows.first().getByTestId('song-switch').click();
    await expect(rows).toHaveCount(0);
    await songs.getByTestId('songs-close').click();
    await expect(tv.getByTestId('songs-open')).toContainText('0 wyłączonych');
  },
);

test(
  'the host switches the ticked songs off and on at once, in a window that fills the screen',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    await tv.getByTestId('settings-open').click();
    await tv.getByTestId('songs-open').click();
    const songs = tv.getByTestId('songs');
    const viewport = tv.viewportSize()!;
    const box = (await songs.boundingBox())!;
    expect(box.width).toBeGreaterThan(viewport.width - 48);
    expect(box.height).toBeGreaterThan(viewport.height - 48);

    await songs.getByTestId('songs-collection').selectOption('fx-sunny');
    const rows = songs.getByTestId('song-row');
    await expect(rows).toHaveCount(10);
    await rows.nth(0).getByTestId('song-select').check();
    await rows.nth(2).getByTestId('song-select').check();
    await expect(songs.getByTestId('songs-selected')).toHaveText('2 zaznaczone');
    await songs.getByTestId('songs-switch-off').click();
    await expect(songs.getByTestId('songs-count')).toHaveText('10 piosenek · 2 wyłączone');
    await expect(rows.nth(0)).toHaveAttribute('data-off', 'true');
    await expect(rows.nth(2)).toHaveAttribute('data-off', 'true');
    await songs.getByTestId('songs-switch-on').click();
    await expect(songs.getByTestId('songs-count')).toHaveText('10 piosenek · 0 wyłączonych');

    await songs.getByTestId('songs-unselect').click();
    await expect(songs.getByTestId('songs-selection')).toHaveCount(0);
  },
);

test(
  'the song list loads more songs when the host scrolls near the end',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    const many = Array.from({ length: 120 }, (_, index) => ({
      spotifyId: `MANY${index}`,
      title: `Song ${index + 1}`,
      artist: 'Many',
      year: 1960 + (index % 60),
      source: 'printed',
      unsure: false,
      collectionYear: 1960,
      conflict: false,
      collections: ['fx-sunny'],
      switchedOn: true,
    }));
    const limits: number[] = [];
    await tv.route(/\/api\/host\/songs\?/, (route) => {
      const limit = Number(new URL(route.request().url()).searchParams.get('limit'));
      limits.push(limit);

      return route.fulfill({
        json: {
          items: many.slice(0, limit),
          total: many.length,
          scope: many.length,
          switchedOff: 0,
          unsure: 0,
          picked: ['fx-sunny'],
          available: [{ code: 'fx-sunny', name: 'Sunny' }],
        },
      });
    });
    await tv.getByTestId('settings-open').click();
    await tv.getByTestId('songs-open').click();
    const songs = tv.getByTestId('songs');
    const rows = songs.getByTestId('song-row');
    await expect(rows).toHaveCount(50);
    await expect(songs.getByTestId('songs-prev')).toHaveCount(0);

    const list = songs.getByRole('region', { name: 'Lista piosenek' });
    const scrollToEnd = () => list.evaluate((element) => element.scrollTo(0, element.scrollHeight));
    await scrollToEnd();
    await expect(rows).toHaveCount(100);
    await scrollToEnd();
    await expect(rows).toHaveCount(120);
    await expect(songs.getByTestId('songs-more')).toHaveCount(0);
    await expect(songs.getByTestId('songs-range')).toHaveText('Pokazano 1–120 z 120');
    expect([...new Set(limits)]).toEqual([50, 100, 150]);
  },
);

test(
  'the song list opens in a running game: a switch applies, a preview does not play over the turn',
  { tag: '@desktop-only' },
  async ({ page, party }) => {
    const { tv } = await setUpTable(party, page);
    await startGame(tv);
    await tv.getByTestId('game-settings-open').click();
    await tv.getByTestId('songs-open').click();
    const songs = tv.getByTestId('songs');
    const rows = songs.getByTestId('song-row');
    await expect(rows.first()).toBeVisible();
    await expect(rows.first().getByTestId('song-preview')).toBeDisabled();

    const saved = tv.waitForResponse(
      (res) => /\/api\/host\/songs\/\w+$/.test(res.url()) && res.request().method() === 'POST',
    );
    await rows.last().getByTestId('song-switch').click();
    expect((await saved).status()).toBe(204);
    await expect(rows.last()).toHaveAttribute('data-off', 'true');
    await songs.getByTestId('songs-close').click();
    await expect(tv.getByTestId('game-settings')).toBeVisible();
    await expect(tv.getByTestId('songs-open')).toContainText('1 wyłączona');
  },
);
