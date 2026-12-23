import { expect, test } from './support';

const SALON = 'sonos-salon';
const QUIET_VOLUME = 25;
const REVEAL_VOLUME = 50;
const anySong = expect.stringMatching(/^spotify:track:/);

test(
  'the Lobby plays Background music, a preview plays over it, and it comes back after the preview',
  { tag: '@desktop-only' },
  async ({ party }) => {
    const tv = await party.openTv();
    await tv.getByTestId('spotify-connect').click();
    await expect(tv.getByTestId('spotify-state')).toHaveText('Spotify');
    const picked = tv.waitForResponse((res) => res.url().endsWith('/api/host/music/speaker'));
    await tv.getByTestId('speaker').selectOption({ label: 'Sonos Salon' });
    await picked;
    const background = [
      { action: 'setVolume', deviceId: SALON, percent: QUIET_VOLUME },
      { action: 'play', deviceId: SALON, trackUri: anySong, positionMs: 0 },
    ];
    expect(await party.speakerCalls()).toEqual(background);

    await tv.getByTestId('settings-open').click();
    await tv.getByTestId('songs-open').click();
    await tv.getByTestId('songs').getByTestId('song-row').first().getByTestId('song-edit').click();
    const dialog = tv.getByTestId('song-edit-dialog');
    await dialog.getByRole('button', { name: 'Odsłuchaj' }).click();
    const preview = [
      { action: 'setVolume', deviceId: SALON, percent: REVEAL_VOLUME },
      { action: 'play', deviceId: SALON, trackUri: anySong, positionMs: 0 },
    ];
    await expect.poll(party.speakerCalls).toEqual([...background, ...preview]);

    expect((await tv.request.post('/api/host/music/speaker', { data: { deviceId: SALON } })).ok()).toBe(true);
    expect(await party.speakerCalls()).toEqual([...background, ...preview]);

    await dialog.getByRole('button', { name: 'Zatrzymaj odsłuch' }).click();
    await expect
      .poll(party.speakerCalls)
      .toEqual([...background, ...preview, { action: 'pause', deviceId: SALON }, ...background]);
  },
);
