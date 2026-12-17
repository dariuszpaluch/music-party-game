import { useRef, useState, type ReactNode } from 'react';

import type { AnswerMode, ClockView } from '../../shared/game';
import type { Dictionary, GameProblem } from '../shared/i18n';
import { postAction } from '../shared/postAction';
import { secondsLeft, useCountdown } from '../shared/useCountdown';
import { TimerRing } from '../ui/TimerRing';
import { AskScreen } from './AskScreen';
import styles from './TitleAsk.module.css';

const TOKEN_HEADER = 'X-Player-Token';
const MS_PER_S = 1_000;

/** The 52 px ring of the ask clock; a component of its own so the countdown re-renders only the ring. */
const AskRing = ({ t, clock }: { t: Dictionary; clock: ClockView }): ReactNode => {
  const left = useCountdown(clock);

  return (
    <TimerRing
      size="sm"
      leftMs={left}
      totalMs={clock.durationMs}
      aria-label={t.titleAskClock(secondsLeft(left))}
      data-testid="ask-clock"
      data-frozen={clock.frozen}
    />
  );
};

/** TAK starts the title step; NIE locks my gap in with no answer, and the steal window opens. The small ring over the chip is the 10 s of the question. */
export const TitleAsk = ({
  t,
  token,
  mode,
  titleMs,
  clock,
}: {
  t: Dictionary;
  token: string;
  mode: AnswerMode;
  titleMs: number;
  clock: ClockView | null;
}): ReactNode => {
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<GameProblem | null>(null);
  // `sending` lags a render behind: two taps in one tick would both pass it
  const inFlight = useRef(false);

  /** Sends the answer. On success the live view moves the phone on, so only a refusal frees the buttons. */
  const answer = (knows: boolean): void => {
    if (inFlight.current) {
      return;
    }

    inFlight.current = true;
    setSending(true);
    setProblem(null);
    void postAction('/api/player/ask', { knows }, { [TOKEN_HEADER]: token }).then((refused) => {
      if (!refused) {
        return;
      }

      inFlight.current = false;
      setSending(false);
      setProblem(refused);
    });
  };

  return (
    <AskScreen
      t={t}
      top={clock && <AskRing t={t} clock={clock} />}
      chip={t.titleAskChip}
      title={t.titleAsk}
      lead={
        <>
          {t.titleAskLead(mode, Math.round(titleMs / MS_PER_S))}
          {problem && (
            <span className={styles.problem} role="alert" data-testid="ask-problem">
              {t.gameErrors[problem]}
            </span>
          )}
        </>
      }
      busy={sending}
      onNo={() => answer(false)}
      onYes={() => answer(true)}
    />
  );
};
