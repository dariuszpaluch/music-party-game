import { useEffect, useState, type ReactNode } from 'react';

import type { Dictionary } from '../../shared/i18n';
import { usePlayerActions } from '../usePlayerActions';
import styles from './SpendActions.module.css';

export type SpendAction = 'skip' | 'trade';

type SpendOptions = {
  t: Dictionary;
  /** What the server allows now (`canSkipSong`, `canTrade` of the view). */
  allowed: Record<SpendAction, boolean>;
  /** Names the turn and its step. The open question closes when it changes (a pause keeps it). */
  turnKey?: string;
  onSkipped?: () => void;
};

export const useSpend = ({
  t,
  allowed,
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
  const spending = usePlayerActions();
  const question = asking && allowed[asking] ? asking : null;
  useEffect(() => setAsking(null), [turnKey]);

  const ask = (action: SpendAction): void => {
    spending.clearProblem();
    setAsking(action);
  };

  const confirm = (action: SpendAction): void => {
    void spending.actions[action]().then((result) => {
      if (result === 'busy') {
        return;
      }

      if (result === 'accepted' && action === 'skip') {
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
    enabled: allowed,
    ask,
    question,
    confirm,
    cancel,
    sending: spending.sending,
    problem: problemLine,
  };
};
