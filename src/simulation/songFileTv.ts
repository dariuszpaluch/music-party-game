import { constants } from 'http2';

import { SONG_FILE_EVENT, type SongFileEvent, type SongFileResult } from '../shared/music';

const EVENT_START = `event: ${SONG_FILE_EVENT}\ndata: `;
const PLAYING_WITHOUT_LENGTH: SongFileResult = { result: 'playing', durationMs: null };
const ANSWERS_TO_A_REPORT: readonly number[] = [constants.HTTP_STATUS_NO_CONTENT, constants.HTTP_STATUS_NOT_FOUND];

export const songFileCounts = { played: 0 };

/**
 * Opens a TV that says it plays every Song file. Gives a reader of all Song file events so far. The reader throws when
 * the stream or a report failed before `closing` aborted. Abort `closing` before the app stops.
 */
export const openTvWithSound = async (url: string, closing: AbortSignal): Promise<() => string> => {
  const res = await fetch(`${url}/api/host/events`, { signal: closing });
  const answered = new Set<string>();
  let events = '';
  let failure: { cause: unknown } | undefined;

  const keepFailure = (cause: unknown): void => {
    if (!closing.aborted) {
      failure ??= { cause };
    }
  };

  const report = async ({ playId, tvId }: NonNullable<SongFileEvent>): Promise<void> => {
    const answer = await fetch(`${url}/api/host/song-files/${playId}/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...PLAYING_WITHOUT_LENGTH, tvId }),
      signal: closing,
    });
    const text = await answer.text();

    if (!ANSWERS_TO_A_REPORT.includes(answer.status)) {
      throw new Error(`the report answered ${answer.status} ${text}`);
    }
  };

  const take = (event: string): void => {
    events += `${event}\n`;
    const play = JSON.parse(event.slice(EVENT_START.length)) as SongFileEvent;

    if (play && !answered.has(play.playId)) {
      answered.add(play.playId);
      songFileCounts.played += 1;
      report(play).catch(keepFailure);
    }
  };

  const readAll = async (): Promise<void> => {
    const decoder = new TextDecoder();
    let unread = '';

    for await (const chunk of res.body!) {
      const parts = (unread + decoder.decode(chunk, { stream: true })).split('\n\n');
      unread = parts.pop() ?? '';
      parts.filter((part) => part.startsWith(EVENT_START)).forEach(take);
    }

    throw new Error('the stream ended');
  };

  readAll().catch(keepFailure);

  return () => {
    if (failure) {
      throw new Error('simulator: the TV lost its Song file events', failure);
    }

    return events;
  };
};
