import { useRef, useState, type ReactNode } from 'react';

import { SKIP_COST, TRADE_COST } from '../../shared/game';
import type { Dictionary, GameProblem } from '../shared/i18n';
import { postAction } from '../shared/postAction';
import { Button } from '../ui/Button';
import { SkipButton } from '../ui/SkipButton';
import styles from './SpendActions.module.css';

const TOKEN_HEADER = 'X-Player-Token';

type Action = 'skip' | 'trade';

type SpendOptions = {
  t: Dictionary;
  token: string;
  tokens: number;
  paused: boolean;
  /** What to do after a skip went through. */
  onSkipped?: () => void;
};

/**
 * The "Tak / Nie" question before a skip or a trade, so a mis-tap costs nothing (docs/mockups/Phone-Turn.dc.html).
 * The screen puts `prompt` (the question and a refusal) where it fits and calls `ask` from its own button.
 * @param options - Texts, my seat token and tokens, whether the game is paused and what to do after a skip.
 * @returns which actions are possible, `ask`, the open question and its prompt.
 */
export const useSpend = ({
  t,
  token,
  tokens,
  paused,
  onSkipped,
}: SpendOptions): {
  enabled: Record<Action, boolean>;
  ask: (action: Action) => void;
  question: Action | null;
  prompt: ReactNode;
} => {
  const [asking, setAsking] = useState<Action | null>(null);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<GameProblem | null>(null);
  // `sending` state lags a render behind: two taps in one tick would both pass it
  const inFlight = useRef(false);
  const enabled: Record<Action, boolean> = {
    skip: tokens >= SKIP_COST && !paused,
    trade: tokens >= TRADE_COST && !paused,
  };
  // The question goes away when the action stops being possible (a pause, or tokens spent elsewhere)
  const question = asking && enabled[asking] ? asking : null;

  const ask = (action: Action): void => {
    setProblem(null);
    setAsking(action);
  };
  const confirm = (action: Action): void => {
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

  const prompt = (
    <>
      {problem && (
        <p className={styles.problem} role="alert" data-testid="spend-problem">
          {problem === 'deck-empty' ? t.spendDeckEmpty : t.gameErrors[problem]}
        </p>
      )}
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
            <Button size="lg" data-testid="spend-no" disabled={sending} onClick={() => setAsking(null)}>
              {t.spendNo}
            </Button>
          </div>
        </div>
      )}
    </>
  );
  return { enabled, ask, question, prompt };
};

/**
 * "Pomiń" (my turn only) and "Wymień" (my own turn after the lock-in): two ways to spend tokens, each asks "Tak / Nie"
 * first (`useSpend`). On my turn the skip sits in a 1:2 row with the main action (`children`, "Zatwierdź") and there is
 * no trade. Someone else's turn has "Wymień" in the dock (`PhoneWatch`).
 * @param props - Texts, my seat token and tokens, whether the game is paused, whether a skip makes sense now
 * (my turn, guessing), what to do after a skip went through and the main action beside the skip.
 * @returns the buttons, or the question while one is asked.
 */
export const SpendActions = ({
  canSkip,
  children,
  ...options
}: SpendOptions & {
  canSkip: boolean;
  /** The main action of my turn; the skip button and this one share the row. */
  children?: ReactNode;
}): ReactNode => {
  const { enabled, ask, question, prompt } = useSpend(options);
  return (
    <div className={styles.spendBox}>
      {prompt}
      {(canSkip || !question) && (
        // Zatwierdź stays in place while the question is open, so the layout does not jump; inert blocks its taps
        <div className={canSkip ? styles.two : styles.one} inert={canSkip && question !== null}>
          {canSkip && (
            <SkipButton lang={options.t.lang} data-testid="skip" disabled={!enabled.skip} onClick={() => ask('skip')} />
          )}
          {canSkip ? (
            children
          ) : (
            <Button
              variant="gold"
              size="lg"
              full
              data-testid="trade"
              disabled={!enabled.trade}
              onClick={() => ask('trade')}
            >
              {options.t.trade}
            </Button>
          )}
        </div>
      )}
    </div>
  );
};
