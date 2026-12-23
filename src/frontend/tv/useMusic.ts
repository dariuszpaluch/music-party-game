import { useCallback, useEffect, useState } from 'react';

import { MUSIC_PROBLEMS, type MusicProblem, type MusicStatus } from '../../shared/music';
import { refusalOf } from '../shared/postAction';

const REFRESH_EVENT = 'focus';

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

  const post = useCallback(
    async (path: string, body?: unknown): Promise<void> => {
      try {
        const res = await fetch(`/api/host/music/${path}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body ?? {}),
        });
        setActionProblem(res.ok ? null : await refusalOf(res, MUSIC_PROBLEMS));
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
    setRevealVolume: (percent: number) => post('reveal-volume', { percent }),
    setQuietVolume: (percent: number) => post('quiet-volume', { percent }),
    test: () => post('test'),
  };
};
