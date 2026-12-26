import { useCallback, useEffect, useState } from 'react';

import type { SongCollectionFilter } from '../../shared/songs';
import type { YearsStatus } from '../../shared/years';
import { readJson } from '../shared/readJson';

const POLL_MS = 1500;

type SongChoice = { spotifyIds: string[] } | { collection: SongCollectionFilter };

const request = (method: 'GET' | 'POST', path: string, body?: unknown): Promise<YearsStatus> =>
  fetch(`/api/host/years${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).then(readJson<YearsStatus>);

/**
 * The TV polls instead of using the game stream: the check is a host tool, outside the game state. A new `refreshKey`
 * reads the status again.
 */
export const useYears = ({ refreshKey }: { refreshKey?: string | null } = {}) => {
  const [status, setStatus] = useState<YearsStatus>();
  const [failed, setFailed] = useState(false);
  const running = status?.job.running ?? false;

  const run = useCallback((call: Promise<YearsStatus>): Promise<void> => {
    return call
      .then((next) => {
        setStatus(next);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, []);

  useEffect(() => void run(request('GET', '')), [run, refreshKey]);
  useEffect(() => {
    if (!running) {
      return undefined;
    }

    const timer = setInterval(() => void run(request('GET', '')), POLL_MS);

    return () => clearInterval(timer);
  }, [running, run]);

  const start = useCallback(
    (songs: SongChoice = { collection: 'all' }) => run(request('POST', '/check', songs)),
    [run],
  );
  const stop = useCallback(() => run(request('POST', '/stop')), [run]);

  const askMoreAi = useCallback(() => run(request('POST', '/more-ai')), [run]);

  return { status, failed, start, stop, askMoreAi };
};
