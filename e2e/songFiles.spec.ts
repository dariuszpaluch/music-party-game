import type { Page } from '@playwright/test';

import type { SongsPage } from '../src/shared/songs';
import { turnInfo } from './partyTable';
import { expect, startGame, test, type Party } from './support';

const SONG_START_S = 30;

const openTvWithPlayers = async (party: Party): Promise<Page> => {
  const tv = await party.openTv();
  await party.joinByApi('Kasia');
  await party.joinByApi('Ola');

  return tv;
};

const startGameWithoutSpotify = async (party: Party): Promise<Page> => {
  const tv = await openTvWithPlayers(party);
  await expect(tv.getByTestId('start-game')).toBeEnabled();
  await expect(tv.getByTestId('spotify-alert')).toHaveCount(0);
  await expect(tv.getByTestId('music-problem')).toHaveCount(0);
  await startGame(tv);

  return tv;
};

const audioOf = (tv: Page) =>
  tv.getByTestId('song-file').evaluate((audio: HTMLAudioElement) => ({
    seconds: audio.currentTime,
    volume: audio.volume,
    isPlaying: !audio.paused && !audio.ended,
  }));

const playedSongs = async (party: Party): Promise<string[]> =>
  (await party.speakerCalls()).flatMap((call) => (call.action === 'play' ? [call.trackUri] : []));

test.describe('a Song with a file', () => {
  test.use({ collections: 'song-files' });

  test('plays on the TV from the Song start to the Reveal, and Spotify plays nothing', async ({ page, party }) => {
    const tv = await startGameWithoutSpotify(party);
    await expect.poll(async () => (await audioOf(tv)).seconds).toBeGreaterThan(SONG_START_S);
    const first = await audioOf(tv);
    expect(first).toMatchObject({ volume: 0.25, isPlaying: true });
    expect(first.seconds).toBeLessThan(SONG_START_S * 1.5);
    await tv.getByTestId('volume-up').click();
    await expect.poll(async () => (await audioOf(tv)).volume).toBe(0.35);
    await expect.poll(async () => (await audioOf(tv)).seconds).toBeGreaterThan(first.seconds);

    await tv.getByTestId('pause-toggle').click();
    await expect.poll(async () => (await audioOf(tv)).isPlaying).toBe(false);
    await tv.getByTestId('pause-toggle').click();
    await expect.poll(async () => (await audioOf(tv)).isPlaying).toBe(true);

    const { title } = await turnInfo(page);
    await party.endClock();
    await expect(tv.getByTestId('reveal-title')).toHaveText(title);
    await expect.poll(async () => (await audioOf(tv)).volume).toBe(0.5);
    expect(await audioOf(tv)).toMatchObject({ isPlaying: true });
    expect((await audioOf(tv)).seconds).toBeGreaterThan(first.seconds);
    expect(await playedSongs(party)).toEqual([]);
  });
});

test.describe('a Song with data only in the tags of its file', () => {
  test.use({ collections: 'song-file-tags' });

  test('shows the title, the artist, the year and the cover of the tags, also next to a broken file, and the Song list says so', async ({
    page,
    party,
  }) => {
    const tv = await startGameWithoutSpotify(party);
    const turn = await turnInfo(page);
    const [, number] = /^Tagged Song (\d)$/.exec(turn.title) ?? [];
    expect(turn).toMatchObject({ artist: `Tagged/Band ${number}`, year: 1970 + Number(number) });

    await party.endClock();
    await expect(tv.getByTestId('reveal-title')).toHaveText(turn.title);
    const cover = tv.getByTestId('reveal-cover');
    await expect(cover).toHaveAttribute('src', /^\/api\/covers\/[\w-]{36}$/);
    await expect.poll(() => cover.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(1);
    await expect(tv.getByTestId('cover-credit')).toHaveCount(0);

    const { items } = (await (await tv.request.get('/api/host/songs')).json()) as SongsPage;
    expect(items.find(({ title }) => title === turn.title)).toMatchObject({ year: turn.year, source: 'tags' });
    expect(await playedSongs(party)).toEqual([]);
  });
});

test.describe('a Collection of Songs with a file and one with only links', () => {
  test.use({ collections: 'song-file-tags' });

  test('the Lobby asks for Spotify only while the picked Collections need it, and the volume needs no Spotify', async ({
    party,
  }) => {
    const tv = await openTvWithPlayers(party);
    const alert = tv.getByTestId('spotify-alert');
    const missing = tv.getByTestId('start-missing');
    await expect(tv.getByTestId('start-game')).toBeEnabled();
    await expect(alert).toHaveCount(0);

    await tv.getByTestId('collection-links').click();
    await expect(alert).toBeVisible();
    await expect(missing).toHaveText('Brakuje: połączenia ze Spotify');

    await tv.getByTestId('collection-links').click();
    await expect(alert).toHaveCount(0);
    await expect(missing).toHaveCount(0);

    await tv.getByTestId('settings-open').click();
    const saved = tv.waitForResponse((res) => res.url().endsWith('/api/host/music/quiet-volume'));
    await tv.getByTestId('lobby-settings').getByTestId('quiet-volume').fill('40');
    expect((await saved).status()).toBe(200);
    await expect.poll(async () => (await audioOf(tv)).volume).toBe(0.4);
  });
});

test.describe('a Song whose file is missing', () => {
  test.use({ collections: 'song-files-missing' });

  test('plays from Spotify after the host connects it in the game, and the TV is silent', async ({ page, party }) => {
    const tv = await startGameWithoutSpotify(party);
    const { songId } = await turnInfo(page);

    const banner = tv.getByTestId('game-music-problem');
    await expect(banner).toContainText('Spotify nie jest połączone');
    await tv.getByTestId('connect-spotify').click();
    await expect(banner).toContainText('Najpierw wybierz głośnik.');
    await tv.getByTestId('game-settings-open').click();
    const picked = tv.waitForResponse((res) => res.url().endsWith('/api/host/music/speaker'));
    await tv.getByTestId('game-settings').getByTestId('speaker').selectOption({ label: 'Sonos Salon' });
    await picked;
    await tv.keyboard.press('Escape');
    await tv.getByTestId('retry-music').click();

    await expect.poll(async () => (await playedSongs(party)).at(-1)).toBe(`spotify:track:${songId}`);
    expect(await audioOf(tv)).toMatchObject({ seconds: 0, isPlaying: false });
    await expect(tv.getByTestId('game-music-problem')).toBeHidden();
  });
});
