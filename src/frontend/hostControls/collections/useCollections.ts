import { useCallback, useEffect, useRef, useState } from 'react';

import type { CollectionPickStatus, CollectionCode } from '../../../shared/collections';
import { HOST_DATA_ACTIONS } from '../../../shared/hostActions';
import { jsonPost } from '../../shared/postAction';
import { readJson } from '../../shared/readJson';
import { useHostControls, useHostRequests } from '../hostControls';

/** Reads the Collections with each new `version` (`hostDataVersions.collections` of the view), not while it is undefined. */
export const useCollections = (version: string | undefined) => {
  const { urlOf, headers } = useHostRequests(useHostControls());
  const [status, setStatus] = useState<CollectionPickStatus>();
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const latestRequest = useRef(0);
  const shownRequest = useRef(0);

  const request = useCallback(
    (address: string, init: RequestInit): Promise<void> => {
      latestRequest.current += 1;
      const current = latestRequest.current;

      const show = (apply: () => void): void => {
        if (current > shownRequest.current) {
          shownRequest.current = current;
          apply();
        }
      };

      return fetch(urlOf(address), init)
        .then(readJson<CollectionPickStatus>)
        .then((nextStatus) =>
          show(() => {
            setStatus(nextStatus);
            setFailed(false);
          }),
        )
        .catch(() => show(() => setFailed(true)));
    },
    [urlOf],
  );

  const load = useCallback(
    (): Promise<void> => request(HOST_DATA_ACTIONS.readCollections.address, { headers }),
    [request, headers],
  );

  useEffect(() => {
    if (version !== undefined) {
      void load();
    }
  }, [version, load]);

  const pick = useCallback(
    (code: CollectionCode, isChosen: boolean): Promise<void> => {
      setSaving(true);

      return request(HOST_DATA_ACTIONS.chooseCollections.address, jsonPost({ code, isChosen }, headers)).finally(() =>
        setSaving(false),
      );
    },
    [request, headers],
  );

  return { status, failed, saving, pick, load };
};
