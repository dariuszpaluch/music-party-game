import { useEffect, useState, type ReactNode } from 'react';

import { SKIP_COST, TRADE_COST } from '../../shared/game';
import type { Dictionary } from '../shared/i18n';
import { useAction } from '../shared/useAction';
import { sendPlayerAction } from './playerActions';
import styles from './SpendActions.module.css';

export type SpendAction = 'skip' | 'trade';

type SpendOptions = {
  t: Dictionary;
  playerKey: string;
  tokens: number;
  paused: boolean;
  /** Names the turn and its step. The open question closes when it changes (a pause keeps it). */
  turnKey?: string;
  onSkipped?: () => void;
};

export const useSpend = ({
  t,
  playerKey,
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
  const spending = useAction();
  const enabled: Record<SpendAction, boolean> = {
    skip: tokens >= SKIP_COST && !paused,
    trade: tokens >= TRADE_COST && !paused,
  };
  const question = asking && enabled[asking] ? asking : null;
  useEffect(() => setAsking(null), [turnKey]);

  const ask = (action: SpendAction): void => {
    spending.clear();
    setAsking(action);
  };

  const confirm = (action: SpendAction): void => {
    void spending
      .run(() => sendPlayerAction(playerKey, { name: action }))
      ?.then((refused) => {
        if (!refused && action === 'skip') {
          onSkipped?.();
        }

        setAsking(null);
      });
  };

  const { problem } = spending;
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
    sending: spending.sending,
    problem: problemLine,
  };
};
