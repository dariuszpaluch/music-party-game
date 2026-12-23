import type { ReactNode } from 'react';

import type { AnswerView, PublicPlayer, RevealView } from '../../../shared/game';
import { useHostActions } from '../../hostControls/useHostActions';
import type { Dictionary } from '../../shared/i18n';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { InfoScreen } from '../InfoScreen';
import styles from './VerdictScreen.module.css';

const givenAnswerOf = (t: Dictionary, { mode, title, artist }: AnswerView): string => {
  if (mode === 'voice') {
    return t.answerSpokenLabel;
  }

  return title || artist ? [title, artist].map((part) => (part ? `„${part}”` : '-')).join(' · ') : t.answerNone;
};

/** The Phone host's Verdict: the right Answer and "Źle" / "Dobrze · +1 żeton". */
export const VerdictScreen = ({
  t,
  reveal,
  active,
  isOwnTurn,
}: {
  t: Dictionary;
  reveal: RevealView;
  active: PublicPlayer;
  isOwnTurn: boolean;
}): ReactNode => {
  const { actions, sending, problem } = useHostActions();
  const { card, answer } = reveal;

  return (
    <InfoScreen
      data-testid="phone-verdict"
      art={
        !isOwnTurn && <Avatar avatar={active.avatar} name={active.name} color={active.color} size={72} ring="player" />
      }
      title={isOwnTurn ? t.verdictTitleOwn : t.verdictTitle(active.name)}
      sub={isOwnTurn ? t.verdictLeadOwn : t.verdictLead}
    >
      {answer && (
        <p className={styles.given} data-testid="phone-verdict-answer">
          {givenAnswerOf(t, answer)}
        </p>
      )}
      <div className={styles.rightAnswer} data-testid="phone-verdict-right-answer">
        <span className={styles.label}>{t.verdictRightAnswer}</span>
        <span className={styles.title}>{card.title}</span>
        <span className={styles.artist}>
          {card.artist} · {card.year}
        </span>
      </div>
      <div className={styles.buttons}>
        <Button
          size="xl"
          icon="x"
          disabled={sending}
          data-testid="phone-verdict-no"
          onClick={() => void actions.verdict({ accepted: false })}
        >
          {t.hostWrong}
        </Button>
        <Button
          variant="primary"
          size="xl"
          icon="check"
          disabled={sending}
          data-testid="phone-verdict-give"
          onClick={() => void actions.verdict({ accepted: true })}
        >
          {t.hostRight}
        </Button>
      </div>
      {problem && (
        <p className={styles.problem} role="alert">
          {t.gameErrors[problem]}
        </p>
      )}
    </InfoScreen>
  );
};
