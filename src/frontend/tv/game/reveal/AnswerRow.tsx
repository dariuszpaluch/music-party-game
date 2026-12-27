import type { ReactNode } from 'react';

import type { AnswerView } from '../../../../shared/game';
import type { Dictionary } from '../../../shared/i18n';
import { Button } from '../../../ui/Button';
import { useTvText } from '../../tvLang';
import { KnownAnswerSign } from './KnownAnswerSign';
import styles from './RevealMain.module.css';

const spokenTextOf = (t: Dictionary, verdict: AnswerView['verdict']): string => {
  if (verdict === 'pending') {
    return t.answerSpokenAsk;
  }

  return verdict === 'given' ? t.verdictGiven : t.verdictNone;
};

const shownAnswerOf = (t: Dictionary, answer: AnswerView): { className: string; text: string } => {
  if (answer.mode === 'voice') {
    return { className: styles.answerTyped, text: spokenTextOf(t, answer.verdict) };
  }

  if (!answer.title && !answer.artist) {
    return { className: styles.answerNone, text: t.answerNone };
  }

  const typed = [answer.title, answer.artist].map((part) => (part ? `„${part}”` : '-')).join(' · ');

  return { className: styles.answerTyped, text: typed };
};

export const AnswerRow = ({
  answer,
  onJudge,
  isJudging,
  hostPlays,
  playerId,
  onKnownAnswerShown,
}: {
  answer: AnswerView | null;
  onJudge: (accepted: boolean) => void;
  isJudging: boolean;
  hostPlays: boolean;
  playerId: string;
  /** Set until the Token flew to the player. Called after the flight. */
  onKnownAnswerShown?: () => void;
}): ReactNode => {
  const t = useTvText();

  if (!answer) {
    return null;
  }

  const { verdict, mode } = answer;
  const voice = mode === 'voice';
  const shown = shownAnswerOf(t, answer);

  const rowData = {
    'data-testid': 'reveal-answer',
    'data-verdict': verdict,
    'data-mode': mode,
    'data-correct': verdict === 'given',
  };

  if (answer.tokenGranted) {
    return (
      <div className={`${styles.answer} ${styles.answerRight}`} {...rowData}>
        <KnownAnswerSign playerId={playerId} onShown={onKnownAnswerShown}>
          {mode === 'type' && (answer.title || answer.artist) && (
            <span className={styles.answerTyped} data-testid="reveal-answer-text">
              {shown.text}
            </span>
          )}
        </KnownAnswerSign>
      </div>
    );
  }

  return (
    <div className={`${styles.answer} ${verdict === 'pending' ? styles.answerOpen : ''}`} {...rowData}>
      <div className={styles.answerText}>
        <span className={styles.answerLabel}>{voice ? t.answerSpokenLabel : t.answerRowLabel}</span>
        <span className={shown.className} data-testid="reveal-answer-text">
          {shown.text}
        </span>
      </div>
      {verdict === 'pending' && (
        <>
          <Button
            variant="primary"
            icon="disc"
            data-testid="verdict-give"
            disabled={isJudging}
            onClick={() => onJudge(true)}
          >
            {hostPlays ? t.hostRight : t.answerGive}
          </Button>
          <Button variant="gold" data-testid="verdict-no" disabled={isJudging} onClick={() => onJudge(false)}>
            {hostPlays ? t.hostWrong : t.answerNo}
          </Button>
        </>
      )}
      {verdict === 'given' && <span className={styles.answerNone}>{t.answerFull}</span>}
      {verdict === 'none' && !voice && <span className={styles.answerNone}>{t.verdictNone}</span>}
      {verdict === 'none' && (
        <Button
          size="sm"
          className={styles.accept}
          data-testid="verdict-accept"
          disabled={isJudging}
          onClick={() => onJudge(true)}
        >
          {t.answerAccept}
        </Button>
      )}
    </div>
  );
};
