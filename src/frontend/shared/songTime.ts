import { useEffect, useState } from 'react';

const SECOND_MS = 1_000;
const MINUTE_S = 60;

/**
 * Writes a song position as "m:ss".
 * @param ms - Position in milliseconds (below 0 counts as 0).
 * @returns the text, e.g. `1:05`.
 */
export const formatSongTime = (ms: number): string => {
  const seconds = Math.floor(Math.max(0, ms) / SECOND_MS);
  return `${Math.floor(seconds / MINUTE_S)}:${String(seconds % MINUTE_S).padStart(2, '0')}`;
};

/**
 * Writes the song position with its length: `0:12 / 3:45`, or only `0:12` when the length is unknown.
 * @param elapsedMs - Position in ms; past the end it shows the length (the TV count does not know when the song ends).
 * @param durationMs - Length in ms, or null.
 * @returns the text.
 */
export const formatSongProgress = (elapsedMs: number, durationMs: number | null): string =>
  durationMs === null
    ? formatSongTime(elapsedMs)
    : `${formatSongTime(Math.min(elapsedMs, durationMs))} / ${formatSongTime(durationMs)}`;

/**
 * The position of the song on the speaker. The server does not know it, so the TV counts it: from the song start of
 * the settings when the song changes, stopped while the game is paused, and moved by the host's "+15 s".
 * shortcut: a reload of the TV starts the count from the song start again, and an undo that replays the song does not reset it;
 * upgrade when the server reports the position of the speaker.
 * @param songId - Names the song of the turn (a new one starts at `startMs`).
 * @param paused - The game is paused.
 * @param startMs - Where the speaker starts a song (the song start of the settings).
 * @returns the position in ms and `add`, which moves it forward.
 */
export const useSongTime = (
  songId: string | null,
  paused: boolean,
  startMs: number,
): { elapsedMs: number; add: (ms: number) => void } => {
  const [counted, setCounted] = useState({ songId, ms: startMs });
  useEffect(() => {
    if (paused) return undefined;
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
