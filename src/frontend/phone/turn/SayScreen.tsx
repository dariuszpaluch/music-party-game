import type { ReactNode } from 'react';

import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import type { Draft } from '../draft';
import styles from './AnswerStepScreen.module.css';
import { BigSeconds } from './BigSeconds';
import { useGiveAnswer, type AnswerProps } from './useGiveAnswer';

const EMPTY_ANSWER: Draft = { title: '', artist: '' };

export const SayScreen = ({ t, playerKey, position, cardKey, clock }: AnswerProps): ReactNode => {
  const { sending, problem, send } = useGiveAnswer(playerKey, position, 'voice', cardKey);

  return (
    <>
      <div className={styles.say} data-testid="voice-screen">
        {clock && <BigSeconds t={t} clock={clock} />}
        <span className={styles.now}>
          <Icon name="mic" size={26} />
          {t.sayNow}
        </span>
        <h1 className={styles.sayHead}>{t.sayHead}</h1>
      </div>
      <div className={styles.actions}>
        {problem && (
          <p className={styles.problem} role="alert" data-testid="give-answer-problem">
            {t.gameErrors[problem]}
          </p>
        )}
        <Button
          variant="primary"
          size="xl"
          icon="check"
          full
          data-testid="give-answer"
          disabled={sending}
          onClick={() => send(EMPTY_ANSWER)}
        >
          {t.sayDone}
        </Button>
      </div>
    </>
  );
};
