import { useCallback, useEffect, useState } from 'react';

import type { DecksStatus, EditionCode } from '../../shared/decks';

export const useDecks = () => {
  const [status, setStatus] = useState<DecksStatus>();
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch('/api/host/decks')
      .then((res) => (res.ok ? (res.json() as Promise<DecksStatus>) : Promise.reject(new Error(String(res.status)))))
      .then(setStatus)
      .catch(() => setFailed(true));
  }, []);

  const pick = useCallback(async (picked: EditionCode[]): Promise<void> => {
    setSaving(true);

    try {
      const res = await fetch('/api/host/decks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ picked }),
      });

      if (!res.ok) {
        throw new Error(String(res.status));
      }

      setStatus((await res.json()) as DecksStatus);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }, []);

  return { status, failed, saving, pick };
};
