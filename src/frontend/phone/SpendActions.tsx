import { useEffect, useRef, useState, type ReactNode } from 'react';

import { SKIP_COST, TRADE_COST } from '../../shared/game';
import type { Dictionary, GameProblem } from '../shared/i18n';
import { postAction } from '../shared/postAction';
import { Button } from '../ui/Button';
import { SkipButton } from '../ui/SkipButton';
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
 * The "Tak / Nie" question before a skip or a trade, so a mis-tap costs nothing (docs/mockups/Phone-Turn.dc.html).
 * The screen calls `ask` from its own button. It shows either `prompt` (the small question box and a refusal) or its
 * own question screen with `confirm` and `cancel`, and `problem` (the refusal) where it fits.
 * @param options - Texts, my seat token and tokens, whether the game is paused, the turn key and what to do after a skip.
 * @returns which actions are possible, `ask`, the open question, its answers, whether one is on its way, the refusal
 * line and the prompt.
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
  prompt: ReactNode;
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

  const prompt = (
    <>
      {problemLine}
      {question && (
        <div
          className={styles.ask}
          role="alertdialog"
          aria-label={question === 'skip' ? t.skipAsk : t.tradeAsk}
          data-testid="spend-ask"
        >
          <p className={styles.askText}>{question === 'skip' ? t.skipAsk : t.tradeAsk}</p>
          {question === 'trade' && <p className={styles.askLead}>{t.tradeAskLead}</p>}
          <div className={styles.askButtons}>
            <Button
              variant="gold"
              size="lg"
              data-testid="spend-yes"
              disabled={sending}
              onClick={() => confirm(question)}
            >
              {t.confirmYes}
            </Button>
            <Button size="lg" data-testid="spend-no" disabled={sending} onClick={cancel}>
              {t.spendNo}
            </Button>
          </div>
        </div>
      )}
    </>
  );
  return { enabled, ask, question, confirm, cancel, sending, problem: problemLine, prompt };
};

/**
 * "Pomiń" on my turn: it asks "Tak / Nie" first (`useSpend`) and sits in a 1:2 row with the main action (`children`,
 * "Zatwierdź"). The trade is on someone else's turn, in the game frame (`PhoneGame`).
 * @param props - Texts, my seat token and tokens, whether the game is paused, what to do after a skip went through and
 * the main action beside the skip.
 * @returns the buttons and the question while one is asked.
 */
export const SpendActions = ({
  children,
  ...options
}: SpendOptions & {
  /** The main action of my turn; the skip button and this one share the row. */
  children?: ReactNode;
}): ReactNode => {
  const { enabled, ask, question, prompt } = useSpend(options);
  return (
    <div className={styles.spendBox}>
      {prompt}
      {/* Zatwierdź stays in place while the question is open, so the layout does not jump; inert blocks its taps */}
      <div className={styles.two} inert={question !== null}>
        <SkipButton lang={options.t.lang} data-testid="skip" disabled={!enabled.skip} onClick={() => ask('skip')} />
        {children}
      </div>
    </div>
  );
};
