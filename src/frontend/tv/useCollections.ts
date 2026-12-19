import { useCallback, useEffect, useState } from 'react';

import type { CollectionPickStatus, CollectionCode } from '../../shared/collections';

export const useCollections = () => {
  const [status, setStatus] = useState<CollectionPickStatus>();
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch('/api/host/collections')
      .then((res) =>
        res.ok ? (res.json() as Promise<CollectionPickStatus>) : Promise.reject(new Error(String(res.status))),
      )
      .then(setStatus)
      .catch(() => setFailed(true));
  }, []);

  const pick = useCallback(async (picked: CollectionCode[]): Promise<void> => {
    setSaving(true);

    try {
      const res = await fetch('/api/host/collections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ picked }),
      });

      if (!res.ok) {
        throw new Error(String(res.status));
      }

      setStatus((await res.json()) as CollectionPickStatus);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }, []);

  return { status, failed, saving, pick };
};
