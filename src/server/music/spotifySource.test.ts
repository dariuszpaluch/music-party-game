import { KvStore } from '../core';
import { createFakeMusic, type FakeMusic } from './fakeMusic';
import { MusicError, type Playback } from './musicPlayer';
import { createMusicSettings, type MusicSettingsDocument } from './musicSettings';
import type { MusicSource } from './musicSource';
import { createSpotifySource } from './spotifySource';

const SALON = { id: 'sonos-salon', name: 'Sonos Salon' };
const KUCHNIA = { id: 'sonos-kuchnia', name: 'Sonos Kuchnia' };
const SONG = { spotifyId: 'song' };
const start = async () => ({ positionMs: 30_000, volume: 25 });

describe('Spotify as a Music source (fake Spotify)', () => {
  let store: KvStore;
  let settings: MusicSettingsDocument;
  let music: FakeMusic;
  let source: MusicSource;

  const choose = (speaker: typeof SALON | null) => settings.update((current) => ({ ...current, speaker }));

  const refusePause = (playback: Playback | null) => {
    music.player.pause = () => Promise.reject(new MusicError('speaker-restricted'));
    music.player.playback = async () => playback;
  };

  beforeEach(async () => {
    store = new KvStore(':memory:');
    settings = createMusicSettings(store);
    music = createFakeMusic();
    await music.completeLogin('c', 'r');
    await choose(SALON);
    source = createSpotifySource({ music, settings });
  });
  afterEach(() => store.close());

  it('has only a Song with a Spotify id', () => {
    expect([source.has(SONG), source.has({ file: 'made-up.mp3' })]).toEqual([true, false]);
  });

  it('says no-volume for a Speaker that cannot change it', async () => {
    await choose({ id: 'echo-taras', name: 'Echo Taras' });

    await expect(source.setVolume(async () => 40)).rejects.toEqual(new MusicError('no-volume'));
  });

  describe('stop', () => {
    it('pauses the Speaker', async () => {
      await source.play(SONG, start);
      music.calls.length = 0;

      await source.stop();

      expect(music.calls).toEqual([{ action: 'pause', deviceId: SALON.id }]);
    });

    it.each<[string, Playback | null]>([
      ['nothing plays, as after the song ended', null],
      ['the song is paused', { deviceId: SALON.id, isPlaying: false }],
      ['another device plays', { deviceId: 'phone', isPlaying: true }],
    ])('counts as done when Spotify refuses the pause but %s', async (_name, playback) => {
      await source.play(SONG, start);
      refusePause(playback);

      await expect(source.stop()).resolves.toBeUndefined();
    });

    it.each<[string, Playback]>([
      ['the Speaker still plays', { deviceId: SALON.id, isPlaying: true }],
      ['a device without an id plays', { deviceId: null, isPlaying: true }],
    ])('fails when Spotify refuses the pause and %s', async (_name, playback) => {
      await source.play(SONG, start);
      refusePause(playback);

      await expect(source.stop()).rejects.toEqual(new MusicError('speaker-restricted'));
    });

    it('stops the Speaker that got the song, also after the host chose another one', async () => {
      await source.play(SONG, start);
      await choose(KUCHNIA);
      music.calls.length = 0;

      await source.stop();

      expect(music.calls).toEqual([{ action: 'pause', deviceId: SALON.id }]);
    });

    it('does nothing when no Speaker was ever chosen', async () => {
      await choose(null);

      await source.stop();

      expect(music.calls).toEqual([]);
    });
  });
});
