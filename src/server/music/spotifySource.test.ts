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

  describe('after the host picked another Speaker', () => {
    beforeEach(async () => {
      await source.play(SONG, start);
      await choose(KUCHNIA);
      music.calls.length = 0;
    });

    it('pauses the Speaker that plays the song', async () => {
      await source.pause();

      expect(music.calls).toEqual([{ action: 'pause', deviceId: SALON.id }]);
    });

    it('pauses the old Speaker when the play on the new one failed', async () => {
      const failure = new MusicError('rate-limited');
      music.player.play = () => Promise.reject(failure);
      await expect(source.play(SONG, start)).rejects.toBe(failure);
      music.calls.length = 0;

      await source.pause();

      expect(music.calls).toEqual([{ action: 'pause', deviceId: SALON.id }]);
    });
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

    describe('after a change of the Speaker (one account, which refuses a pause of an idle device)', () => {
      let playingOn: string | null;
      let offlineId: string | null;
      let stuckId: string | null;

      const startOn = (deviceId: string) => {
        if (deviceId === offlineId) {
          throw new MusicError('speaker-offline');
        }

        playingOn = deviceId;
      };

      beforeEach(async () => {
        playingOn = null;
        offlineId = null;
        stuckId = null;

        music.player.play = async (_trackUri, deviceId) => {
          startOn(deviceId);

          return null;
        };

        music.player.resume = async (deviceId) => startOn(deviceId);

        music.player.pause = async (deviceId) => {
          if (deviceId !== playingOn || deviceId === stuckId) {
            throw new MusicError('speaker-restricted');
          }

          playingOn = null;
        };

        music.player.playback = async () => (playingOn ? { deviceId: playingOn, isPlaying: true } : null);
        await source.play(SONG, start);
      });

      const resumeOnKuchnia = async () => {
        await source.pause();
        await choose(KUCHNIA);
        await source.resume(async () => 25);
      };

      const failToPlayOnKuchnia = async () => {
        await choose(KUCHNIA);
        offlineId = KUCHNIA.id;
        await expect(source.play(SONG, start)).rejects.toEqual(new MusicError('speaker-offline'));
      };

      it('stops the new Speaker when the song was resumed on it', async () => {
        await resumeOnKuchnia();

        await source.stop();

        expect(playingOn).toBeNull();
      });

      it('stops the old Speaker when the new one did not play', async () => {
        await failToPlayOnKuchnia();

        await source.stop();

        expect(playingOn).toBeNull();
      });

      it.each([
        ['the new Speaker plays a resumed song', KUCHNIA.id, resumeOnKuchnia],
        ['the old Speaker still plays', SALON.id, failToPlayOnKuchnia],
      ])('fails each time when %s and refuses the pause', async (_name, deviceId, change) => {
        await change();
        stuckId = deviceId;

        await expect(source.stop()).rejects.toEqual(new MusicError('speaker-restricted'));
        await expect(source.stop()).rejects.toEqual(new MusicError('speaker-restricted'));
      });

      it('counts as done when a device that the app never used plays', async () => {
        await resumeOnKuchnia();
        playingOn = 'phone';

        await expect(source.stop()).resolves.toBeUndefined();
        expect(playingOn).toBe('phone');
      });

      it('forgets the Speakers after a stop, so the music of the host on an old one does not count', async () => {
        await source.stop();
        await choose(KUCHNIA);
        await source.play(SONG, start);
        playingOn = SALON.id;

        await expect(source.stop()).resolves.toBeUndefined();
        expect(playingOn).toBe(SALON.id);
      });
    });
  });
});
