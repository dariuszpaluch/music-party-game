import { useEffect, useRef, useState, type ReactNode } from 'react';

import { SKIP_COST, TRADE_COST } from '../../shared/game';
import type { Dictionary, GameProblem } from '../shared/i18n';
import { postAction } from '../shared/postAction';
import styles from './SpendActions.module.css';

const TOKEN_HEADER = 'X-Player-Token';

/** A way to spend tokens; each asks "Tak / Nie" first. */
export type SpendAction = 'skip' | 'trade';

type SpendOptions = {
  t: Dictionary;
  token: string;
  tokens: number;
  paused: boolean;
  /** Names the turn and its step. The open question closes when it changes (a pause keeps it). */
  turnKey?: string;
  /** What to do after a skip went through. */
  onSkipped?: () => void;
};

/**
 * The "Tak / Nie" question before a skip or a trade, so a mis-tap costs nothing. The screen calls `ask` from its own
 * button and shows its own question screen (`AskScreen`) with `confirm` and `cancel`, and `problem` (the refusal)
 * where it fits.
 * @param options - Texts, my seat token and tokens, whether the game is paused, the turn key and what to do after a skip.
 * @returns which actions are possible, `ask`, the open question, its answers, whether one is on its way and the refusal
 * line.
 */
export const useSpend = ({
  t,
  token,
  tokens,
  paused,
  turnKey,
  onSkipped,
}: SpendOptions): {
  enabled: Record<SpendAction, boolean>;
  ask: (action: SpendAction) => void;
  question: SpendAction | null;
  confirm: (action: SpendAction) => void;
  cancel: () => void;
  sending: boolean;
  problem: ReactNode;
} => {
  const [asking, setAsking] = useState<SpendAction | null>(null);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<GameProblem | null>(null);
  // `sending` state lags a render behind: two taps in one tick would both pass it
  const inFlight = useRef(false);
  const enabled: Record<SpendAction, boolean> = {
    skip: tokens >= SKIP_COST && !paused,
    trade: tokens >= TRADE_COST && !paused,
  };
  // The question goes away when the action stops being possible (a pause, or tokens spent elsewhere)
  const question = asking && enabled[asking] ? asking : null;
  // A question about an old turn must not come back when `enabled` turns true again on a later one
  useEffect(() => setAsking(null), [turnKey]);

  const ask = (action: SpendAction): void => {
    setProblem(null);
    setAsking(action);
  };
  const confirm = (action: SpendAction): void => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    void postAction(`/api/player/${action}`, {}, { [TOKEN_HEADER]: token }).then((refused) => {
      setProblem(refused);
      if (!refused && action === 'skip') onSkipped?.();
      inFlight.current = false;
      setSending(false);
      setAsking(null);
    });
  };

  const problemLine = problem && (
    <p className={styles.problem} role="alert" data-testid="spend-problem">
      {problem === 'deck-empty' ? t.spendDeckEmpty : t.gameErrors[problem]}
    </p>
  );
  const cancel = (): void => setAsking(null);

  return {
    enabled,
    ask,
    question,
    confirm,
    cancel,
    sending,
    problem: problemLine,
  };
};
