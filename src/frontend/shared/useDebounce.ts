import { useCallback, useEffect, useRef } from 'react';

/**
 * Holds back a value that changes fast. `sendLater` replaces the value that waits and starts the wait again. `sendNow`
 * does nothing when no value waits. A value that still waits is also sent when the component goes away; `drop` it to
 * prevent this. The functions stay the same over renders, and always call the newest `send`.
 */
export const useDebounce = <Value>(
  send: (value: Value) => void,
  waitMs: number,
): { sendLater: (value: Value) => void; sendNow: () => void; drop: () => void; isWaiting: () => boolean } => {
  const latestSend = useRef(send);
  latestSend.current = send;
  const waiting = useRef<{ value: Value; timeout: ReturnType<typeof setTimeout> }>(undefined);

  const drop = useCallback((): void => {
    clearTimeout(waiting.current?.timeout);
    waiting.current = undefined;
  }, []);

  const sendNow = useCallback((): void => {
    if (!waiting.current) {
      return;
    }

    const { value } = waiting.current;
    drop();
    latestSend.current(value);
  }, [drop]);

  const sendLater = useCallback(
    (value: Value): void => {
      drop();
      waiting.current = { value, timeout: setTimeout(sendNow, waitMs) };
    },
    [drop, sendNow, waitMs],
  );

  const isWaiting = useCallback((): boolean => waiting.current !== undefined, []);

  useEffect(() => sendNow, [sendNow]);

  return { sendLater, sendNow, drop, isWaiting };
};
