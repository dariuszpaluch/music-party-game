import { useRef, useState } from 'react';

import type { GameProblem } from './i18n';

/**
 * The "in flight" and "problem" state of one action button (or a group of buttons that must not send at the same time).
 * `run` sends nothing and returns null while a request is in flight. Otherwise it clears the last problem, sends, and
 * keeps the refusal of the answer in `problem`.
 */
export const useAction = (): {
  sending: boolean;
  problem: GameProblem | null;
  run: (send: () => Promise<GameProblem | null>) => Promise<GameProblem | null> | null;
} => {
  const inFlight = useRef(false);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<GameProblem | null>(null);

  const run = (send: () => Promise<GameProblem | null>): Promise<GameProblem | null> | null => {
    if (inFlight.current) {
      return null;
    }

    inFlight.current = true;
    setSending(true);
    setProblem(null);

    return send().then((refused) => {
      inFlight.current = false;
      setSending(false);
      setProblem(refused);

      return refused;
    });
  };

  return { sending, problem, run };
};
