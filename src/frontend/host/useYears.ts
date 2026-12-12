import { useCallback, useEffect, useState } from 'react';

import type { YearsStatus } from '../../shared/years';

const POLL_MS = 1500;

/**
 * Sends one request to the years API.
 * @param path - Path after `/api/host/years`.
 * @param body - JSON body; no body means GET, or POST for `post`.
 * @param post - Use POST.
 * @returns the new status.
 */
const request = async (path: string, post: boolean, body?: unknown): Promise<YearsStatus> => {
  const res = await fetch(`/api/host/years${path}`, {
    method: post ? 'POST' : 'GET',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as YearsStatus;
};

/**
 * The original-year check of the host: progress, the song in progress and the queue, `start` and `stop`. Polls while a
 * check runs. The TV polls instead of using the game stream: the check is a host tool, outside the game state.
 * @returns the status (undefined while it loads), whether the last call failed, `start` and `stop`.
 */
export const useYears = () => {
  const [status, setStatus] = useState<YearsStatus>();
  const [failed, setFailed] = useState(false);
  const running = status?.job.running ?? false;

  /** Runs a call and shows its answer; a failure only sets the flag. */
  const run = useCallback((call: Promise<YearsStatus>): Promise<void> => {
    return call
      .then((next) => {
        setStatus(next);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, []);

  useEffect(() => void run(request('', false)), [run]);
  useEffect(() => {
    if (!running) return undefined;
    const timer = setInterval(() => void run(request('', false)), POLL_MS);
    return () => clearInterval(timer);
  }, [running, run]);

  /** Queues the listed songs (a checked one is looked up again), or every unchecked song without ids. */
  const start = useCallback((trackIds?: string[]) => run(request('/check', true, { trackIds })), [run]);
  const stop = useCallback(() => run(request('/stop', true)), [run]);
  return { status, failed, start, stop };
};
