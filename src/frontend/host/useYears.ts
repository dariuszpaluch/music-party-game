import { useCallback, useEffect, useState } from 'react';

import type { YearsStatus } from '../../shared/years';

const POLL_MS = 1500;

const request = async (path: string, post: boolean, body?: unknown): Promise<YearsStatus> => {
  const res = await fetch(`/api/host/years${path}`, {
    method: post ? 'POST' : 'GET',
    // The server answers 415 to a POST without this type, also when there is no body
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (!res.ok) {
    throw new Error(String(res.status));
  }

  return (await res.json()) as YearsStatus;
};

/** The TV polls instead of using the game stream: the check is a host tool, outside the game state. */
export const useYears = () => {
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

  useEffect(() => void run(request('', false)), [run]);
  useEffect(() => {
    if (!running) {
      return undefined;
    }

    const timer = setInterval(() => void run(request('', false)), POLL_MS);

    return () => clearInterval(timer);
  }, [running, run]);

  /** A checked song is looked up again; without a list, every unchecked song without ids is queued. */
  const start = useCallback((trackIds?: string[]) => run(request('/check', true, { trackIds })), [run]);
  const stop = useCallback(() => run(request('/stop', true)), [run]);

  return { status, failed, start, stop };
};
