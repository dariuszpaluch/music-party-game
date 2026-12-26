import { useCallback, useEffect, useRef, type RefObject } from 'react';

import { VOLUME_MAX, type SongFilePlay, type SongFileReport } from '../../../shared/music';
import { jsonPost } from '../../shared/postAction';

const MS_PER_S = 1_000;
/** The audio follows the server only over this distance, so a change of the volume makes no jump in the song. */
const MAX_DRIFT_S = 2;

/** `controller` aborts when the page must play another song or nothing. */
type Song = { play: SongFilePlay; isLoaded: boolean; controller: AbortController };

const addressOf = ({ playId }: SongFilePlay): string => `/api/host/song-files/${playId}`;

/** Resolves to false when the server does not want this song any more, or does not answer. */
const sendReport = (play: SongFilePlay, report: SongFileReport): Promise<boolean> =>
  fetch(`${addressOf(play)}/report`, jsonPost(report))
    .then(({ ok }) => ok)
    .catch(() => false);

const lengthMsOf = ({ duration }: HTMLAudioElement): number | null =>
  Number.isFinite(duration) ? Math.max(1, Math.round(duration * MS_PER_S)) : null;

const moveTo = (audio: HTMLAudioElement, positionMs: number): void => {
  const seconds = positionMs / MS_PER_S;
  Object.assign(audio, { currentTime: seconds < audio.duration ? seconds : 0 });
};

/**
 * Plays the Song files on this TV page. Render one `<audio>` with `audioRef` for the whole life of the page, and give
 * `follow` each event of the server. It tells the server once per song if the page plays it.
 */
export const useSongFile = (): {
  audioRef: RefObject<HTMLAudioElement | null>;
  follow: (play: SongFilePlay | null) => void;
} => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const songRef = useRef<Song | null>(null);

  const silence = useCallback((audio: HTMLAudioElement): void => {
    if (!songRef.current || songRef.current.controller.signal.aborted) {
      return;
    }

    songRef.current.controller.abort();
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }, []);

  const follow = useCallback(
    (play: SongFilePlay | null): void => {
      const audio = audioRef.current;

      if (!audio) {
        return;
      }

      if (!play) {
        silence(audio);
        songRef.current = null;

        return;
      }

      Object.assign(audio, { volume: play.volume / VOLUME_MAX });

      if (songRef.current?.play.playId === play.playId) {
        songRef.current.play = play;
        syncSong(audio, songRef.current);

        return;
      }

      silence(audio);
      songRef.current = loadSong(audio, play, () => silence(audio));
    },
    [silence],
  );

  useEffect(() => {
    const audio = audioRef.current;

    return () => {
      if (audio) {
        silence(audio);
      }
    };
  }, [silence]);

  return { audioRef, follow };
};

const syncSong = (audio: HTMLAudioElement, { play, isLoaded, controller }: Song): void => {
  if (!isLoaded || controller.signal.aborted || audio.ended) {
    return;
  }

  if (Math.abs(audio.currentTime - play.positionMs / MS_PER_S) > MAX_DRIFT_S) {
    moveTo(audio, play.positionMs);
  }

  if (play.paused) {
    audio.pause();
  } else if (audio.paused) {
    audio.play().catch(() => undefined);
  }
};

const loadSong = (audio: HTMLAudioElement, firstPlay: SongFilePlay, giveUp: () => void): Song => {
  const controller = new AbortController();
  const { signal } = controller;
  const song: Song = { play: firstPlay, isLoaded: false, controller };

  const tellServer = async (report: SongFileReport): Promise<void> => {
    if (signal.aborted) {
      return;
    }

    const isWanted = await sendReport(firstPlay, report);

    if (!isWanted && !signal.aborted) {
      giveUp();
    }
  };

  const startSong = (): void => {
    song.isLoaded = true;
    moveTo(audio, song.play.positionMs);

    if (song.play.paused) {
      return;
    }

    audio
      .play()
      .then((): SongFileReport => ({ result: 'playing', durationMs: lengthMsOf(audio) }))
      .catch((error: unknown): SongFileReport => {
        const isBlocked = error instanceof DOMException && error.name === 'NotAllowedError';

        return { result: isBlocked ? 'blocked' : 'failed' };
      })
      .then(tellServer);
  };

  audio.addEventListener('loadedmetadata', startSong, { signal, once: true });
  audio.addEventListener('error', () => void (song.isLoaded || tellServer({ result: 'failed' })), { signal });
  Object.assign(audio, { src: addressOf(firstPlay) });
  audio.load();

  return song;
};
