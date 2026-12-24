import { useCallback, useEffect, useState } from 'react';

import type { CollectionPickStatus, CollectionCode } from '../../../shared/collections';
import { jsonPost } from '../../shared/postAction';
import { readJson } from '../../shared/readJson';

export const useCollections = () => {
  const [status, setStatus] = useState<CollectionPickStatus>();
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(
    (): Promise<void> =>
      fetch('/api/host/collections')
        .then(readJson<CollectionPickStatus>)
        .then(setStatus)
        .catch(() => setFailed(true)),
    [],
  );

  useEffect(() => void load(), [load]);

  const pick = useCallback(async (picked: CollectionCode[]): Promise<void> => {
    setSaving(true);

    try {
      setStatus(await fetch('/api/host/collections', jsonPost({ picked })).then(readJson<CollectionPickStatus>));
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }, []);

  return { status, failed, saving, pick, load };
};
