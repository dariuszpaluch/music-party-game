import { useCallback, useEffect, useRef } from 'react';

/**
 * Holds back a value that changes fast. `sendLater` replaces the pending value and starts the wait again. `sendNow` does
 * nothing when no value is pending. A pending value is also sent when the component goes away; `drop` it to prevent this.
 * The three functions stay the same over renders, and always call the newest `send`.
 */
export const useDebounce = <Value>(
  send: (value: Value) => void,
  waitMs: number,
): { sendLater: (value: Value) => void; sendNow: () => void; drop: () => void } => {
  const latestSend = useRef(send);
  latestSend.current = send;
  const pending = useRef<{ value: Value; timer: ReturnType<typeof setTimeout> }>(undefined);

  const drop = useCallback((): void => {
    clearTimeout(pending.current?.timer);
    pending.current = undefined;
  }, []);

  const sendNow = useCallback((): void => {
    if (!pending.current) {
      return;
    }

    const { value } = pending.current;
    drop();
    latestSend.current(value);
  }, [drop]);

  const sendLater = useCallback(
    (value: Value): void => {
      drop();
      pending.current = { value, timer: setTimeout(sendNow, waitMs) };
    },
    [drop, sendNow, waitMs],
  );

  useEffect(() => sendNow, [sendNow]);

  return { sendLater, sendNow, drop };
};
