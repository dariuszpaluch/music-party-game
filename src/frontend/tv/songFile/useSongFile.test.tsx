/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import type { SongFilePlay } from '../../../shared/music';
import { mount } from '../../testing/mount';
import { useSongFile } from './useSongFile';

const PLAY: SongFilePlay = { playId: 'one', positionMs: 30_000, volume: 25, paused: false };
const LENGTH_S = 200;

type Sound = { src: string | null; at: number; volume: number; isPlaying: boolean };

/** As a browser: a song that has no `src` any more plays nothing, and its `play()` never succeeds. */
const fakeAudio = (audio: HTMLAudioElement) => {
  let isPlaying = false;
  let position = 0;
  let duration = NaN;
  let playAnswer = (): Promise<void> => Promise.resolve();
  Object.defineProperties(audio, {
    duration: { get: () => duration },
    paused: { get: () => !isPlaying },
    ended: { get: () => position >= duration },
    currentTime: {
      get: () => position,
      set: (seconds: number) => {
        position = seconds;
      },
    },
  });

  return {
    sound: (): Sound => ({ src: audio.getAttribute('src'), at: position, volume: audio.volume, isPlaying }),
    methods: {
      load: () => {
        isPlaying = false;
        position = 0;
        duration = NaN;
      },
      pause: () => {
        isPlaying = false;
      },
      play: () =>
        playAnswer().then(() => {
          if (!audio.getAttribute('src')) {
            throw new DOMException('no source', 'AbortError');
          }

          isPlaying = true;
        }),
    },
    answerPlayWith: (answer: () => Promise<void>) => (playAnswer = answer),
    moveTo: (seconds: number) => (position = seconds),
    loaded: async (seconds = LENGTH_S) => {
      duration = seconds;
      await act(async () => void audio.dispatchEvent(new Event('loadedmetadata')));
    },
    breakDown: () => act(async () => void audio.dispatchEvent(new Event('error'))),
  };
};

describe('useSongFile (fake audio element)', () => {
  let audio: ReturnType<typeof fakeAudio>;
  let send: (play: SongFilePlay | null) => Promise<void>;
  let reports: { url: string; body: unknown }[];
  let reportAnswer: () => Promise<{ ok: boolean }>;
  let unmount: () => void;

  beforeEach(() => {
    reports = [];
    reportAnswer = async () => ({ ok: true });
    Object.assign(globalThis, {
      fetch: (url: string, { body }: { body: string }) => {
        reports.push({ url, body: JSON.parse(body) });

        return reportAnswer();
      },
    });
    (['load', 'pause', 'play'] as const).forEach((method) =>
      Object.defineProperty(HTMLMediaElement.prototype, method, {
        configurable: true,
        value: () => audio.methods[method](),
      }),
    );

    const Probe = () => {
      const { audioRef, follow } = useSongFile();
      send = (play) => act(async () => follow(play));

      return <audio ref={audioRef} />;
    };

    const mounted = mount(<Probe />);
    unmount = mounted.unmount;
    audio = fakeAudio(mounted.container.querySelector('audio')!);
  });

  const report = (body: object, playId = 'one') => ({ url: `/api/host/song-files/${playId}/report`, body });

  it('plays the song at its position and volume, and tells the server its length', async () => {
    await send(PLAY);
    expect(reports).toEqual([]);
    await audio.loaded();

    expect(audio.sound()).toEqual({ src: '/api/host/song-files/one', at: 30, volume: 0.25, isPlaying: true });
    expect(reports).toEqual([report({ result: 'playing', durationMs: 200_000 })]);
  });

  it.each([20, 30])('plays a song of %i s from 0 when the Song start is 30 s', async (length) => {
    await send(PLAY);
    await audio.loaded(length);

    expect(audio.sound()).toMatchObject({ at: 0, isPlaying: true });
  });

  it('says that it does not know the length of an endless stream', async () => {
    await send(PLAY);
    await audio.loaded(Infinity);

    expect(reports).toEqual([report({ result: 'playing', durationMs: null })]);
  });

  it.each([
    ['blocked', 'NotAllowedError'],
    ['failed', 'NotSupportedError'],
  ])('reports %s after a %s', async (result, name) => {
    audio.answerPlayWith(() => Promise.reject(new DOMException('no', name)));
    await send(PLAY);
    await audio.loaded();

    expect(reports).toEqual([report({ result })]);
    expect(audio.sound().isPlaying).toBe(false);
  });

  it('reports failed when the file does not load', async () => {
    await send(PLAY);
    await audio.breakDown();

    expect(reports).toEqual([report({ result: 'failed' })]);
  });

  it('is silent after null', async () => {
    await send(PLAY);
    await audio.loaded();
    await send(null);

    expect(audio.sound()).toMatchObject({ src: null, isPlaying: false });
  });

  it('stays silent and reports nothing when the song loads after the app moved on', async () => {
    await send(PLAY);
    await send(null);
    await audio.loaded();

    expect(audio.sound().isPlaying).toBe(false);
    expect(reports).toEqual([]);
  });

  it('reports nothing when the app moved on while the browser started the sound', async () => {
    let begin = (): void => undefined;
    audio.answerPlayWith(() => new Promise((resolve) => (begin = resolve)));
    await send(PLAY);
    await audio.loaded();
    await send(null);
    await act(async () => begin());

    expect(audio.sound().isPlaying).toBe(false);
    expect(reports).toEqual([]);
  });

  it.each([
    ['refuses its answer: another source plays now', async () => ({ ok: false })],
    ['cannot be reached', () => Promise.reject(new TypeError('offline'))],
  ])('goes silent when the server %s', async (_why, answer) => {
    reportAnswer = answer;
    await send(PLAY);
    await audio.loaded();
    expect(audio.sound()).toMatchObject({ src: null, isPlaying: false });

    await send({ ...PLAY, volume: 50 });
    expect(audio.sound().isPlaying).toBe(false);
  });

  it('plays the next song from its own address', async () => {
    await send(PLAY);
    await audio.loaded();
    await send({ ...PLAY, playId: 'two', positionMs: 0, volume: 50 });
    await audio.loaded();

    expect(audio.sound()).toEqual({ src: '/api/host/song-files/two', at: 0, volume: 0.5, isPlaying: true });
    expect(reports.at(-1)).toEqual(report({ result: 'playing', durationMs: 200_000 }, 'two'));
  });

  describe('a song that plays', () => {
    beforeEach(async () => {
      await send(PLAY);
      await audio.loaded();
    });

    it('pauses and goes on from the same place', async () => {
      audio.moveTo(34);
      await send({ ...PLAY, positionMs: 34_500, paused: true });
      expect(audio.sound()).toMatchObject({ at: 34, isPlaying: false });

      await send({ ...PLAY, positionMs: 34_500 });
      expect(audio.sound()).toMatchObject({ at: 34, isPlaying: true });
    });

    it('changes the volume without a jump of the song', async () => {
      audio.moveTo(39);
      await send({ ...PLAY, positionMs: 40_000, volume: 50 });

      expect(audio.sound()).toMatchObject({ at: 39, volume: 0.5, isPlaying: true });
    });

    it('jumps when the server seeks', async () => {
      audio.moveTo(35);
      await send({ ...PLAY, positionMs: 50_000 });

      expect(audio.sound()).toMatchObject({ at: 50, isPlaying: true });
    });

    it('does not play again after its end', async () => {
      audio.moveTo(LENGTH_S);
      await audio.methods.pause();
      await send({ ...PLAY, positionMs: 199_500, volume: 50 });

      expect(audio.sound().isPlaying).toBe(false);
    });

    it('tells the server only once that it plays', async () => {
      await send({ ...PLAY, positionMs: 31_000 });
      await send({ ...PLAY, positionMs: 32_000, volume: 50 });

      expect(reports).toHaveLength(1);
    });

    it('goes silent when the page goes away', () => {
      unmount();

      expect(audio.sound().isPlaying).toBe(false);
    });
  });

  it('uses the newest volume, position and Pause of a song that still loads', async () => {
    await send({ ...PLAY, paused: true });
    await send({ ...PLAY, positionMs: 45_000, volume: 50, paused: true });
    await audio.loaded();
    expect(audio.sound()).toMatchObject({ at: 45, volume: 0.5, isPlaying: false });
    expect(reports).toEqual([]);

    await send({ ...PLAY, positionMs: 45_000, volume: 50 });
    expect(audio.sound()).toMatchObject({ at: 45, isPlaying: true });
  });
});
