import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

import { VOLUME_MAX, type SongFileEvent, type SongFileReport, type SongFileResult } from '../../../shared/music';
import { jsonPost } from '../../shared/postAction';

const MS_PER_S = 1_000;
/** The audio follows the server only over this distance, so a change of the volume makes no jump in the song. */
const MAX_DRIFT_S = 2;

type SongPlay = NonNullable<SongFileEvent>;

/** `controller` aborts when the page must play another song or nothing. `receivedAt` is when `play` came. */
type Song = {
  play: SongPlay;
  receivedAt: number;
  isLoaded: boolean;
  hasPlayed: boolean;
  controller: AbortController;
};

type SongFilePlayer = {
  follow: (play: SongFileEvent) => void;
  turnSoundOn: () => void;
};

const addressOf = ({ playId }: SongPlay): string => `/api/host/song-files/${playId}`;

/** Resolves to false when the server does not want this song any more, or does not answer. */
const sendReport = (play: SongPlay, result: SongFileResult): Promise<boolean> => {
  const report: SongFileReport = { ...result, tvId: play.tvId };

  return fetch(`${addressOf(play)}/report`, jsonPost(report))
    .then(({ ok }) => ok)
    .catch(() => false);
};

const lengthMsOf = ({ duration }: HTMLAudioElement): number | null =>
  Number.isFinite(duration) ? Math.max(1, Math.round(duration * MS_PER_S)) : null;

const moveTo = (audio: HTMLAudioElement, positionMs: number): void => {
  const seconds = positionMs / MS_PER_S;
  Object.assign(audio, { currentTime: seconds < audio.duration ? seconds : 0 });
};

const positionMsNow = ({ play, receivedAt }: Song): number =>
  play.positionMs + (play.paused ? 0 : performance.now() - receivedAt);

const isBlock = (error: unknown): boolean => error instanceof DOMException && error.name === 'NotAllowedError';

/** Safari gives the sound only to an element whose `play()` ran in a click. The `pause()` keeps it silent. */
const unlock = (audio: HTMLAudioElement): void => {
  audio.play().catch(() => undefined);
  audio.pause();
};

const createSongFilePlayer = (audio: HTMLAudioElement, setIsBlocked: (isBlocked: boolean) => void): SongFilePlayer => {
  let song: Song | null = null;

  const silence = (): void => {
    if (!song || song.controller.signal.aborted) {
      return;
    }

    song.controller.abort();
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  };

  const startSound = (started: Song): Promise<SongFileResult> =>
    audio
      .play()
      .then((): SongFileResult => {
        Object.assign(started, { hasPlayed: true });
        setIsBlocked(false);

        return { result: 'playing', durationMs: lengthMsOf(audio) };
      })
      .catch((error: unknown): SongFileResult => {
        if (!isBlock(error)) {
          return { result: 'failed' };
        }

        setIsBlocked(true);

        return { result: 'blocked' };
      });

  const tellServer = async ({ play, controller: { signal } }: Song, result: SongFileResult): Promise<void> => {
    if (signal.aborted) {
      return;
    }

    const isWanted = await sendReport(play, result);

    if (!isWanted && !signal.aborted) {
      silence();
    }
  };

  const startAndTell = (started: Song): void => void startSound(started).then((result) => tellServer(started, result));

  const load = (play: SongPlay): void => {
    const controller = new AbortController();
    const { signal } = controller;
    const loading: Song = {
      play,
      receivedAt: performance.now(),
      isLoaded: false,
      hasPlayed: false,
      controller,
    };
    song = loading;

    const startSong = (): void => {
      loading.isLoaded = true;
      moveTo(audio, loading.play.positionMs);

      if (!loading.play.paused) {
        startAndTell(loading);
      }
    };

    const failToLoad = (): void => {
      if (!loading.isLoaded) {
        void tellServer(loading, { result: 'failed' });
      }
    };

    audio.addEventListener('loadedmetadata', startSong, { signal, once: true });
    audio.addEventListener('error', failToLoad, { signal });
    Object.assign(audio, { src: addressOf(play) });
    audio.load();
  };

  const sync = (known: Song): void => {
    const { play, isLoaded, controller } = known;

    if (!isLoaded || controller.signal.aborted || audio.ended) {
      return;
    }

    if (!play.hasEnded && Math.abs(audio.currentTime - play.positionMs / MS_PER_S) > MAX_DRIFT_S) {
      moveTo(audio, play.positionMs);
    }

    if (play.paused) {
      audio.pause();
    } else if (audio.paused) {
      void startSound(known);
    }
  };

  return {
    follow: (play) => {
      const known = song?.play.playId === play?.playId ? song : null;

      if (!play || (play.hasEnded && !known?.hasPlayed)) {
        silence();
        song = null;

        return;
      }

      Object.assign(audio, { volume: play.volume / VOLUME_MAX });

      if (known) {
        Object.assign(known, { play, receivedAt: performance.now() });
        sync(known);

        return;
      }

      silence();
      load(play);
    },
    turnSoundOn: () => {
      setIsBlocked(false);

      if (!song?.isLoaded || song.controller.signal.aborted || song.play.paused) {
        unlock(audio);

        return;
      }

      const positionMs = positionMsNow(song);

      if (positionMs >= audio.duration * MS_PER_S) {
        unlock(audio);

        return;
      }

      moveTo(audio, positionMs);
      startAndTell(song);
    },
  };
};

/**
 * Plays the Song files on this TV page. Render one `<audio>` with `audioRef` for the whole life of the page. It tells the
 * server once per song if the page plays it, and again after `turnSoundOn`.
 */
export const useSongFile = (): {
  audioRef: RefObject<HTMLAudioElement | null>;
  /** Give it each event of the server, and null when the connection is lost. */
  follow: (play: SongFileEvent) => void;
  /** The browser refused the last sound, and nobody called `turnSoundOn` after that. */
  isBlocked: boolean;
  /** Call it in a click. The song that this page must play goes on from where it would be now. */
  turnSoundOn: () => void;
} => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const playerRef = useRef<SongFilePlayer | null>(null);
  const [isBlocked, setIsBlocked] = useState(false);

  useEffect(() => {
    if (!audioRef.current) {
      return undefined;
    }

    const player = createSongFilePlayer(audioRef.current, setIsBlocked);
    playerRef.current = player;

    return () => player.follow(null);
  }, []);

  const follow = useCallback((play: SongFileEvent): void => playerRef.current?.follow(play), []);
  const turnSoundOn = useCallback((): void => playerRef.current?.turnSoundOn(), []);

  return { audioRef, follow, isBlocked, turnSoundOn };
};
