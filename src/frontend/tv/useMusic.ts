import { useCallback, useEffect, useState } from 'react';

import { MUSIC_PROBLEMS, type MusicProblem, type MusicStatus } from '../../shared/music';
import { jsonPost, sendRequest } from '../shared/postAction';

const REFRESH_EVENT = 'focus';

export const useMusic = () => {
  const [status, setStatus] = useState<MusicStatus>();
  const [hasReadFailed, setHasReadFailed] = useState(false);
  const [actionProblem, setActionProblem] = useState<MusicProblem | null>(null);

  const refresh = useCallback((): void => {
    fetch('/api/host/music')
      .then((res) => (res.ok ? (res.json() as Promise<MusicStatus>) : Promise.reject(new Error(String(res.status)))))
      .then((nextStatus) => {
        setStatus(nextStatus);
        setHasReadFailed(false);
      })
      .catch(() => setHasReadFailed(true));
  }, []);

  useEffect(() => {
    refresh();
    window.addEventListener(REFRESH_EVENT, refresh);

    return () => window.removeEventListener(REFRESH_EVENT, refresh);
  }, [refresh]);

  const post = useCallback(
    async (path: string, body?: unknown): Promise<void> => {
      setActionProblem(await sendRequest(`/api/host/music/${path}`, jsonPost(body ?? {}), MUSIC_PROBLEMS));
      refresh();
    },
    [refresh],
  );

  const readProblem = hasReadFailed ? 'failed' : (status?.problem ?? null);

  return {
    status,
    problem: actionProblem ?? readProblem,
    pickSpeaker: (deviceId: string) => post('speaker', { deviceId }),
    setRevealVolume: (percent: number) => post('reveal-volume', { percent }),
    setQuietVolume: (percent: number) => post('quiet-volume', { percent }),
    test: () => post('test'),
  };
};
