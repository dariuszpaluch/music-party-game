import { SONG_FILE_EVENT, type SongFileEvent, type SongFileResult } from '../shared/music';

const EVENT_START = `event: ${SONG_FILE_EVENT}\ndata: `;
/** With no length the answer changes nothing in the saved game, so it cannot come between a move and its check. */
const PLAYING: SongFileResult = { result: 'playing', durationMs: null };

export const songFileCounts = { played: 0 };

/** Opens a TV that says it plays every Song file. Gives a reader of all Song file events so far. Closes with the app. */
export const openTvWithSound = async (url: string): Promise<() => string> => {
  const res = await fetch(`${url}/api/host/events`);
  const answered = new Set<string>();
  let events = '';

  const take = (event: string): void => {
    events += `${event}\n`;
    const play = JSON.parse(event.slice(EVENT_START.length)) as SongFileEvent;

    if (play && !answered.has(play.playId)) {
      answered.add(play.playId);
      songFileCounts.played += 1;
      void fetch(`${url}/api/host/song-files/${play.playId}/report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...PLAYING, tvId: play.tvId }),
      })
        .then((answer) => answer.text())
        .catch(() => undefined);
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
  };

  readAll().catch(() => undefined);

  return () => events;
};
