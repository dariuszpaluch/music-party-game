import { useEffect, useState } from 'react';

import type { JoinLink } from '../../../shared/game';
import { readJson } from '../../shared/readJson';

const JOIN_LINK_RETRY_MS = 2_000;

export const useJoinLink = (): JoinLink | undefined => {
  const [link, setLink] = useState<JoinLink>();
  useEffect(() => {
    let retry: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    const load = (): void => {
      fetch('/api/host/join')
        .then(readJson<JoinLink>)
        .then((next) => !stopped && setLink(next))
        .catch(() => {
          if (!stopped) {
            retry = setTimeout(load, JOIN_LINK_RETRY_MS);
          }
        });
    };

    load();

    return () => {
      stopped = true;
      clearTimeout(retry);
    };
  }, []);

  return link;
};
