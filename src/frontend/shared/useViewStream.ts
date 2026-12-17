import { useEffect, useRef, useState } from 'react';

import { VIEW_EVENT } from '../../shared/game';

/** Wait before a stream the server closed is opened again. */
const REOPEN_MS = 2_000;

/** A dropped network is reconnected by the browser itself. A stream the server refused (an error status) is closed for good by the browser, so this hook calls `onRefused` and opens it again later. */
export const useViewStream = <T>(
  url: string | null,
  onRefused?: () => void,
): { view: T | undefined; live: boolean } => {
  const [view, setView] = useState<T>();
  const [live, setLive] = useState(false);
  const refused = useRef(onRefused);
  refused.current = onRefused;

  useEffect(() => {
    // A new stream (e.g. a fresh join) must not show the view of the previous one
    setView(undefined);
    setLive(false);

    if (!url) {
      return undefined;
    }

    let source: EventSource | undefined;
    let reopen: ReturnType<typeof setTimeout> | undefined;

    const open = (): void => {
      source = new EventSource(url);
      source.addEventListener(VIEW_EVENT, (event) => {
        setView(JSON.parse(event.data) as T);
        setLive(true);
      });

      source.onerror = () => {
        setLive(false);

        if (source?.readyState !== EventSource.CLOSED) {
          return;
        }

        refused.current?.();
        reopen = setTimeout(open, REOPEN_MS);
      };
    };

    open();

    return () => {
      source?.close();
      clearTimeout(reopen);
    };
  }, [url]);

  return { view, live };
};
