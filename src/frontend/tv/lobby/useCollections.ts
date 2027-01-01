import { useCallback, useEffect, useRef, useState } from 'react';

import type { CollectionPickStatus, CollectionCode } from '../../../shared/collections';
import { jsonPost } from '../../shared/postAction';
import { readJson } from '../../shared/readJson';

/** Reads the Collections with each new `version` (`hostDataVersions.collections` of the view), not while it is undefined. */
export const useCollections = (version: string | undefined) => {
  const [status, setStatus] = useState<CollectionPickStatus>();
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const latestRequest = useRef(0);
  const shownRequest = useRef(0);

  const request = useCallback((init?: RequestInit): Promise<void> => {
    latestRequest.current += 1;
    const current = latestRequest.current;

    const show = (apply: () => void): void => {
      if (current > shownRequest.current) {
        shownRequest.current = current;
        apply();
      }
    };

    return fetch('/api/host/collections', init)
      .then(readJson<CollectionPickStatus>)
      .then((nextStatus) =>
        show(() => {
          setStatus(nextStatus);
          setFailed(false);
        }),
      )
      .catch(() => show(() => setFailed(true)));
  }, []);

  useEffect(() => {
    if (version !== undefined) {
      void request();
    }
  }, [version, request]);

  const pick = useCallback(
    (picked: CollectionCode[]): Promise<void> => {
      setSaving(true);

      return request(jsonPost({ picked })).finally(() => setSaving(false));
    },
    [request],
  );

  const load = useCallback((): Promise<void> => request(), [request]);

  return { status, failed, saving, pick, load };
};
