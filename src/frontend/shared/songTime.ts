import { useEffect, useState } from 'react';

const SECOND_MS = 1_000;
const MINUTE_S = 60;

export const formatSongTime = (ms: number): string => {
  const seconds = Math.floor(Math.max(0, ms) / SECOND_MS);

  return `${Math.floor(seconds / MINUTE_S)}:${String(seconds % MINUTE_S).padStart(2, '0')}`;
};

export const formatSongProgress = (elapsedMs: number, durationMs: number | null): string =>
  durationMs === null
    ? formatSongTime(elapsedMs)
    : `${formatSongTime(Math.min(elapsedMs, durationMs))} / ${formatSongTime(durationMs)}`;

type SongPlay = { songId: string | null; songPlayId: string | null; startMs: number };
type Counted = Pick<SongPlay, 'songId' | 'songPlayId'> & { ms: number };

const countedOf = (last: Counted, { songId, songPlayId, startMs }: SongPlay): Counted => {
  const isNewPlay = songPlayId !== null && songPlayId !== last.songPlayId;

  return isNewPlay || songId !== last.songId ? { songId, songPlayId, ms: startMs } : last;
};

/**
 * The position of the song on the speaker, counted on the TV (the server does not know it). It starts again at
 * `startMs` with a new `songId` or a new `songPlayId`; a null `songPlayId` is unknown and changes nothing. `add` moves
 * it by the host's "+15 s".
 */
export const useSongTime = ({
  songId,
  songPlayId,
  startMs,
  paused,
}: SongPlay & { paused: boolean }): { elapsedMs: number; add: (ms: number) => void } => {
  const [last, setLast] = useState<Counted>({ songId, songPlayId, ms: startMs });
  const counted = countedOf(last, { songId, songPlayId, startMs });

  if (counted !== last) {
    setLast(counted);
  }

  const add = (ms: number): void => setLast((current) => ({ ...current, ms: current.ms + ms }));
  useEffect(() => {
    if (paused) {
      return undefined;
    }

    const timer = setInterval(() => add(SECOND_MS), SECOND_MS);

    return () => clearInterval(timer);
  }, [songId, songPlayId, paused]);

  return { elapsedMs: counted.ms, add };
};
