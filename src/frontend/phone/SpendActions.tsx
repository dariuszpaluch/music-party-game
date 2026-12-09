import { useRef, useState, type ReactNode } from 'react';

import { SKIP_COST, TRADE_COST } from '../../shared/game';
import type { Dictionary, GameProblem } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import { postAction } from '../shared/postAction';
import styles from './SpendActions.module.css';

const TOKEN_HEADER = 'X-Player-Token';

type Action = 'skip' | 'trade';

/**
 * "Pomiń" (my turn only) and "Wymień" (always): two ways to spend tokens. A tap asks "Tak / Nie" first, so a
 * mis-tap costs nothing (docs/mockups/Phone-Turn.dc.html).
 * @param props - Texts, my seat token and tokens, whether the game is paused, whether a skip makes sense now
 * (my turn, guessing) and what to do after a skip went through.
 * @returns the buttons, or the question while one is asked.
 */
export const SpendActions = ({
  t,
  token,
  tokens,
  paused,
  canSkip,
  onSkipped,
}: {
  t: Dictionary;
  token: string;
  tokens: number;
  paused: boolean;
  canSkip: boolean;
  onSkipped?: () => void;
}): ReactNode => {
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

  const button = (action: Action, label: string, icon?: ReactNode): ReactNode => (
    <button
      type="button"
      className={enabled[action] ? styles.spend : `${styles.spend} ${styles.off}`}
      data-testid={action}
      disabled={!enabled[action]}
      onClick={() => ask(action)}
    >
      {icon}
      {label}
    </button>
  );

  return (
    <div className={styles.spendBox}>
      {problem && (
        <p className={styles.problem} role="alert" data-testid="spend-problem">
          {problem === 'deck-empty' ? t.spendDeckEmpty : t.gameErrors[problem]}
        </p>
      )}
      {question ? (
        <div
          className={styles.ask}
          role="alertdialog"
          aria-label={question === 'skip' ? t.skipAsk : t.tradeAsk}
          data-testid="spend-ask"
        >
          <p className={styles.askText}>{question === 'skip' ? t.skipAsk : t.tradeAsk}</p>
          {question === 'trade' && <p className={styles.askLead}>{t.tradeAskLead}</p>}
          <div className={styles.askButtons}>
            <button
              type="button"
              className={styles.yes}
              data-testid="spend-yes"
              disabled={sending}
              onClick={() => confirm(question)}
            >
              {t.confirmYes}
            </button>
            <button
              type="button"
              className={styles.no}
              data-testid="spend-no"
              disabled={sending}
              onClick={() => setAsking(null)}
            >
              {t.spendNo}
            </button>
          </div>
        </div>
      ) : (
        <div className={canSkip ? styles.two : styles.one}>
          {canSkip && button('skip', t.skip, <Icon name="skip-forward" size={16} strokeWidth={2} />)}
          {button('trade', t.trade)}
        </div>
      )}
    </div>
  );
};
