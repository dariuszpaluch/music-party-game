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

/**
 * The position of the song on the speaker, counted on the TV (the server does not know it). It starts again at `startMs`
 * when a Music problem goes away outside a Pause: the retry played the Song again. `add` moves it by the host's "+15 s".
 */
export const useSongTime = ({
  songId,
  paused,
  startMs,
  hasProblem,
}: {
  songId: string | null;
  paused: boolean;
  startMs: number;
  hasProblem: boolean;
}): { elapsedMs: number; add: (ms: number) => void } => {
  const [counted, setCounted] = useState({ songId, ms: startMs });
  const [hadProblem, setHadProblem] = useState(hasProblem);

  if (hadProblem !== hasProblem) {
    setHadProblem(hasProblem);

    if (hadProblem && !paused) {
      setCounted({ songId, ms: startMs });
    }
  }

  useEffect(() => {
    if (paused) {
      return undefined;
    }

    const timer = setInterval(
      () => setCounted((last) => ({ songId, ms: (last.songId === songId ? last.ms : startMs) + SECOND_MS })),
      SECOND_MS,
    );

    return () => clearInterval(timer);
  }, [songId, paused, startMs]);
  const elapsedMs = counted.songId === songId ? counted.ms : startMs;

  return {
    elapsedMs,
    add: (ms) => setCounted({ songId, ms: elapsedMs + ms }),
  };
};
