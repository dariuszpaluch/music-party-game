import type { Page } from '@playwright/test';

import type { SongsPage } from '../src/shared/songs';
import { turnInfo } from './partyTable';
import { expect, startGame, test, type Party } from './support';

const SONG_START_S = 30;

const startGameOnTv = async (party: Party): Promise<Page> => {
  const tv = await party.openTv();
  await party.joinByApi('Kasia');
  await party.joinByApi('Ola');
  await tv.getByTestId('spotify-connect').click();
  await expect(tv.getByTestId('spotify-state')).toHaveText('Spotify');
  const picked = tv.waitForResponse((res) => res.url().endsWith('/api/host/music/speaker'));
  await tv.getByTestId('speaker').selectOption({ label: 'Sonos Salon' });
  await picked;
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
    const tv = await startGameOnTv(party);
    await expect.poll(async () => (await audioOf(tv)).seconds).toBeGreaterThan(SONG_START_S);
    const first = await audioOf(tv);
    expect(first).toMatchObject({ volume: 0.25, isPlaying: true });
    expect(first.seconds).toBeLessThan(SONG_START_S * 1.5);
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
    const tv = await startGameOnTv(party);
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

test.describe('a Song whose file is missing', () => {
  test.use({ collections: 'song-files-missing' });

  test('plays from Spotify, and the TV is silent', async ({ page, party }) => {
    const tv = await startGameOnTv(party);
    const { songId } = await turnInfo(page);

    await expect.poll(async () => (await playedSongs(party)).at(-1)).toBe(`spotify:track:${songId}`);
    expect(await audioOf(tv)).toMatchObject({ seconds: 0, isPlaying: false });
    await expect(tv.getByTestId('game-music-problem')).toBeHidden();
  });
});
