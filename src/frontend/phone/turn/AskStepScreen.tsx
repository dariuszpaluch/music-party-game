import { useState, type ReactNode } from 'react';

import type { AnswerMode, ClockView } from '../../../shared/game';
import type { Dictionary } from '../../shared/i18n';
import { useAction } from '../../shared/useAction';
import { sendPlayerAction } from '../playerActions';
import { AskRing } from './AskRing';
import { AskScreen } from './AskScreen';
import styles from './AskStepScreen.module.css';

const MS_PER_S = 1_000;

export const AskStepScreen = ({
  t,
  playerKey,
  mode,
  answerMs,
  clock,
}: {
  t: Dictionary;
  playerKey: string;
  mode: AnswerMode;
  answerMs: number;
  clock: ClockView | null;
}): ReactNode => {
  const asking = useAction();
  const [answered, setAnswered] = useState(false);

  const answer = (knows: boolean): void => {
    if (answered) {
      return;
    }

    void asking
      .run(() => sendPlayerAction(playerKey, { name: 'ask', knows }))
      .then((result) => {
        if (result === 'accepted') {
          setAnswered(true);
        }
      });
  };

  return (
    <AskScreen
      t={t}
      top={clock && <AskRing t={t} clock={clock} />}
      chip={t.askStepChip}
      title={t.askStep}
      lead={
        <>
          {t.askStepLead(mode, Math.round(answerMs / MS_PER_S))}
          {asking.problem && (
            <span className={styles.problem} role="alert" data-testid="ask-problem">
              {t.gameErrors[asking.problem]}
            </span>
          )}
        </>
      }
      busy={asking.sending || answered}
      onNo={() => answer(false)}
      onYes={() => answer(true)}
    />
  );
};
