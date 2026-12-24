import type { ReactNode } from 'react';

import type { AnswerView, PublicPlayer, RevealView } from '../../shared/game';
import type { Dictionary } from '../shared/i18n';
import type { useAction } from '../shared/useAction';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { InfoScreen } from './InfoScreen';
import { sendPlayerAction } from './playerActions';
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
  playerKey,
  reveal,
  active,
  isOwnTurn,
  verdictAction,
}: {
  t: Dictionary;
  playerKey: string;
  reveal: RevealView;
  active: PublicPlayer;
  isOwnTurn: boolean;
  verdictAction: ReturnType<typeof useAction>;
}): ReactNode => {
  const { card, answer, turnId } = reveal;
  const judge = (accepted: boolean): void =>
    void verdictAction.run(() => sendPlayerAction(playerKey, { name: 'verdict', accepted, turnId }));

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
          disabled={verdictAction.sending}
          data-testid="phone-verdict-no"
          onClick={() => judge(false)}
        >
          {t.hostWrong}
        </Button>
        <Button
          variant="primary"
          size="xl"
          icon="check"
          disabled={verdictAction.sending}
          data-testid="phone-verdict-give"
          onClick={() => judge(true)}
        >
          {t.hostRight}
        </Button>
      </div>
      {verdictAction.problem && (
        <p className={styles.problem} role="alert">
          {t.gameErrors[verdictAction.problem]}
        </p>
      )}
    </InfoScreen>
  );
};
