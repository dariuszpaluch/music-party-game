import { useCallback, useRef, useState } from 'react';

import type { GameProblem } from './i18n';

/** `busy`: nothing was sent, because the last request of the same group is still in flight. */
export type ActionResult = 'accepted' | 'refused' | 'busy';

type Send<Problem> = () => Promise<Problem | null>;

/** A named action: it takes its data only when it has some. */
export type Act<Data> = (...data: keyof Data extends never ? [] : [data: Data]) => Promise<ActionResult>;

/**
 * The "in flight" and "problem" state of one action button (or a group of buttons that must not send at the same time).
 * `send` resolves to the refusal, or to null when the server took the request. `run` and `runAlways` clear the last
 * problem, send, and give their own result. `problem` keeps only the refusal of the newest of them. `run` sends nothing
 * while its last request is in flight. `runAlways` never gives `busy` and does not touch `sending`: it is for a saved
 * value, where each change counts. `clear` drops the shown problem; it is the same function in every render.
 */
export const useAction = <Problem extends string = GameProblem>(): {
  sending: boolean;
  problem: Problem | null;
  run: (send: Send<Problem>) => Promise<ActionResult>;
  runAlways: (send: Send<Problem>) => Promise<ActionResult>;
  clear: () => void;
} => {
  const inFlight = useRef(false);
  const newestRun = useRef(0);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);

  const clear = useCallback((): void => setProblem(null), []);

  const runAlways = async (send: Send<Problem>): Promise<ActionResult> => {
    newestRun.current += 1;
    const thisRun = newestRun.current;
    setProblem(null);
    const refusal = await send();

    if (thisRun === newestRun.current) {
      setProblem(refusal);
    }

    return refusal === null ? 'accepted' : 'refused';
  };

  const run = async (send: Send<Problem>): Promise<ActionResult> => {
    if (inFlight.current) {
      return 'busy';
    }

    inFlight.current = true;
    setSending(true);

    try {
      return await runAlways(send);
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  };

  return { sending, problem, run, runAlways, clear };
};
