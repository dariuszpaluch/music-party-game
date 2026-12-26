import { useEffect, useRef, useState } from 'react';

import { PING_EVENT, PING_MS, VIEW_EVENT } from '../../shared/game';
import { parseView } from './useCountdown';

const REOPEN_MS = 2_000;
/** A stream that is silent this long is dead: a ping comes every `PING_MS`. */
const SILENT_MS = 2 * PING_MS;

export type ViewStreamOptions<Other> = {
  /** Called when the server refused the stream (an error status), before the next try. */
  onRefused?: () => void;
  /**
   * Hold no stream while the page is hidden. A phone freezes a hidden page, and its stream can then stay open but
   * dead. The server also reads a player with no stream as an Away player.
   */
  closeWhenHidden?: boolean;
  /** One more event of the stream. `onEvent` gets the data of each one. */
  otherEvent?: { name: string; onEvent: (data: Other) => void };
};

/**
 * The last view of the stream at `url`. It opens a new stream when the stream is silent for `SILENT_MS`, and
 * `REOPEN_MS` after the server refused it. A new stream keeps the view until its first view comes.
 */
export const useViewStream = <T, Other = never>(
  url: string | null,
  { onRefused, closeWhenHidden = false, otherEvent }: ViewStreamOptions<Other> = {},
): T | undefined => {
  const [view, setView] = useState<T>();
  const refused = useRef(onRefused);
  refused.current = onRefused;
  const onOtherEvent = useRef(otherEvent?.onEvent);
  onOtherEvent.current = otherEvent?.onEvent;
  const otherName = otherEvent?.name;

  useEffect(() => {
    setView(undefined);

    if (!url) {
      return undefined;
    }

    let source: EventSource | undefined;
    let reopen: ReturnType<typeof setTimeout> | undefined;

    const close = (): void => {
      source?.close();
      clearTimeout(reopen);
    };

    const openAfter = (ms: number): void => {
      clearTimeout(reopen);
      reopen = setTimeout(open, ms);
    };

    const open = (): void => {
      close();
      source = new EventSource(url);
      openAfter(SILENT_MS);
      source.addEventListener(VIEW_EVENT, (event) => {
        setView(parseView<T>(event.data));
        openAfter(SILENT_MS);
      });
      source.addEventListener(PING_EVENT, () => openAfter(SILENT_MS));

      if (otherName !== undefined) {
        source.addEventListener(otherName, (event) => {
          onOtherEvent.current?.(JSON.parse(event.data) as Other);
          openAfter(SILENT_MS);
        });
      }

      source.onerror = () => {
        if (source?.readyState !== EventSource.CLOSED) {
          return;
        }

        refused.current?.();
        openAfter(REOPEN_MS);
      };
    };

    if (!closeWhenHidden) {
      open();

      return close;
    }

    const followPage = (): void => (document.visibilityState === 'hidden' ? close() : open());
    followPage();
    document.addEventListener('visibilitychange', followPage);

    return () => {
      document.removeEventListener('visibilitychange', followPage);
      close();
    };
  }, [url, closeWhenHidden, otherName]);

  return view;
};
