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
 * The original-year check of the host: progress, the unsure list, start and fix. Polls while a check runs.
 * @returns the status (undefined while it loads), whether the last call failed, `start` and `fix`.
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

  const start = useCallback(() => run(request('/check', true)), [run]);
  const fix = useCallback((trackId: string, year: number) => run(request(`/${trackId}`, true, { year })), [run]);
  return { status, failed, start, fix };
};
