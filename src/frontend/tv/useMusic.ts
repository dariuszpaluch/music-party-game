import { useCallback, useEffect, useRef, useState } from 'react';

import { MUSIC_PROBLEMS, type MusicProblem, type MusicStatus } from '../../shared/music';
import { jsonPost, sendRequest } from '../shared/postAction';
import { readJson } from '../shared/readJson';

const REFRESH_EVENT = 'focus';

export const useMusic = () => {
  const [status, setStatus] = useState<MusicStatus>();
  const [hasReadFailed, setHasReadFailed] = useState(false);
  const [actionProblem, setActionProblem] = useState<MusicProblem | null>(null);
  const latestRead = useRef(0);

  const refresh = useCallback((): void => {
    latestRead.current += 1;
    const read = latestRead.current;
    const isLatest = (): boolean => read === latestRead.current;

    fetch('/api/host/music')
      .then(readJson<MusicStatus>)
      .then((nextStatus) => {
        if (isLatest()) {
          setStatus(nextStatus);
          setHasReadFailed(false);
        }
      })
      .catch(() => {
        if (isLatest()) {
          setHasReadFailed(true);
        }
      });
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
    /** Only the problem of the last action of the host. */
    actionProblem,
    /** Reads the status again. The same function in every render. */
    refresh,
    pickSpeaker: (deviceId: string) => post('speaker', { deviceId }),
    setRevealVolume: (percent: number) => post('reveal-volume', { percent }),
    setQuietVolume: (percent: number) => post('quiet-volume', { percent }),
    test: () => post('test'),
  };
};
