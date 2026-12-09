import { useCallback, useEffect, useState } from 'react';

import type { DecksStatus, EditionCode } from '../../shared/decks';

/**
 * Deck settings of the host: the editions with their card counts and the picked ones.
 * @returns the status (undefined while it loads), whether the last save failed, whether a save runs, and `pick`.
 */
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

  /** Saves the new pick; the server answers with the new status. */
  const pick = useCallback(async (picked: EditionCode[]): Promise<void> => {
    setSaving(true);
    try {
      const res = await fetch('/api/host/decks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ picked }),
      });
      if (!res.ok) throw new Error(String(res.status));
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
