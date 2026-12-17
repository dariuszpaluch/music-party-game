import { useCallback, useEffect, useState } from 'react';

import { MUSIC_PROBLEMS, type MusicProblem, type MusicStatus } from '../../shared/music';

/** Window focus: the host may have switched the speaker on in another app, so the list is read again. */
const REFRESH_EVENT = 'focus';

const problemOf = async (res: Response): Promise<MusicProblem> => {
  const body = (await res.json().catch(() => ({}))) as { error?: unknown };

  return MUSIC_PROBLEMS.find((code) => code === body.error) ?? 'failed';
};

export const useMusic = () => {
  const [status, setStatus] = useState<MusicStatus>();
  const [actionProblem, setActionProblem] = useState<MusicProblem | null>(null);

  const refresh = useCallback((): void => {
    fetch('/api/host/music')
      .then((res) => (res.ok ? (res.json() as Promise<MusicStatus>) : Promise.reject(new Error(String(res.status)))))
      .then(setStatus)
      .catch(() => setActionProblem('failed'));
  }, []);

  useEffect(() => {
    refresh();
    window.addEventListener(REFRESH_EVENT, refresh);

    return () => window.removeEventListener(REFRESH_EVENT, refresh);
  }, [refresh]);

  /** A refused action shows its problem; the status is read again either way. */
  const post = useCallback(
    async (path: string, body?: unknown): Promise<void> => {
      try {
        const res = await fetch(`/api/host/music/${path}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body ?? {}),
        });
        setActionProblem(res.ok ? null : await problemOf(res));
      } catch {
        setActionProblem('failed');
      }

      refresh();
    },
    [refresh],
  );

  return {
    status,
    problem: actionProblem ?? status?.problem ?? null,
    pickSpeaker: (deviceId: string) => post('speaker', { deviceId }),
    setVolume: (percent: number) => post('volume', { percent }),
    setGuessVolume: (percent: number) => post('guess-volume', { percent }),
    test: () => post('test'),
  };
};
