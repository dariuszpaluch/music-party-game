import { useEffect, useRef, useState, type ReactNode } from 'react';

import { SKIP_COST, TRADE_COST } from '../../shared/game';
import type { Dictionary, GameProblem } from '../shared/i18n';
import { postAction } from '../shared/postAction';
import styles from './SpendActions.module.css';

const PLAYER_KEY_HEADER = 'X-Player-Key';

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
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<GameProblem | null>(null);
  const inFlight = useRef(false);
  const enabled: Record<SpendAction, boolean> = {
    skip: tokens >= SKIP_COST && !paused,
    trade: tokens >= TRADE_COST && !paused,
  };
  const question = asking && enabled[asking] ? asking : null;
  useEffect(() => setAsking(null), [turnKey]);

  const ask = (action: SpendAction): void => {
    setProblem(null);
    setAsking(action);
  };

  const confirm = (action: SpendAction): void => {
    if (inFlight.current) {
      return;
    }

    inFlight.current = true;
    setSending(true);
    void postAction(`/api/player/${action}`, {}, { [PLAYER_KEY_HEADER]: playerKey }).then((refused) => {
      setProblem(refused);

      if (!refused && action === 'skip') {
        onSkipped?.();
      }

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
