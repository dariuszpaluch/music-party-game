import type { CSSProperties, ReactNode } from 'react';

import type { AnswerMode, PublicPlayer, TurnView } from '../../../shared/game';
import type { Dictionary } from '../../shared/i18n';
import { Avatar } from '../../ui/Avatar';
import { ClockRing } from '../../ui/ClockRing';
import { InfoScreen } from '../InfoScreen';
import styles from './WaitScreen.module.css';

export const WaitScreen = ({
  t,
  turn,
  active,
  mode,
}: {
  t: Dictionary;
  turn: TurnView;
  active: PublicPlayer;
  mode: AnswerMode;
}): ReactNode => {
  const answerStep = turn.confirmedSelection !== null;
  const titleSub = mode === 'voice' ? t.waitSaying : t.waitTyping;

  const waitingFor = (): string => {
    if (turn.ask === 'open') {
      return t.waitAsking;
    }

    return answerStep ? titleSub : t.waitSelecting;
  };

  return (
    <InfoScreen
      data-testid="their-turn"
      art={
        <Avatar
          avatar={active.avatar}
          name={active.name}
          color={active.color}
          size={112}
          ring="player"
          ringWidth={4}
          glow
          gapWidth={4}
        />
      }
      title={t.theirTurn(active.name)}
      sub={waitingFor()}
    >
      {turn.clock && (
        <div className={styles.clock} data-testid="watch-clock" data-frozen={turn.clock.frozen}>
          <ClockRing
            size="md"
            clock={turn.clock}
            style={{ '--tone': answerStep ? active.color : 'var(--text-2)' } as CSSProperties}
          />
          <span className={styles.label}>{t.waitClock(active.name)}</span>
        </div>
      )}
    </InfoScreen>
  );
};
