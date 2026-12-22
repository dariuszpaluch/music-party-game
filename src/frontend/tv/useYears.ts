import { useCallback, useEffect, useState } from 'react';

import type { SongCollectionFilter } from '../../shared/songs';
import type { YearsStatus } from '../../shared/years';

const POLL_MS = 1500;

/** The songs of a new Year check. `spotifyIds` checks these songs again, also with a result. */
type SongChoice = { spotifyIds: string[] } | { collection: SongCollectionFilter };

const request = async (path: string, post: boolean, body?: unknown): Promise<YearsStatus> => {
  const res = await fetch(`/api/host/years${path}`, {
    method: post ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (!res.ok) {
    throw new Error(String(res.status));
  }

  return (await res.json()) as YearsStatus;
};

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

  useEffect(() => void run(request('', false)), [run, refreshKey]);
  useEffect(() => {
    if (!running) {
      return undefined;
    }

    const timer = setInterval(() => void run(request('', false)), POLL_MS);

    return () => clearInterval(timer);
  }, [running, run]);

  const start = useCallback((songs: SongChoice = { collection: 'all' }) => run(request('/check', true, songs)), [run]);
  const stop = useCallback(() => run(request('/stop', true)), [run]);

  return { status, failed, start, stop };
};
