import type { ReactNode } from 'react';

import type { PublicPlayer, StealWindow } from '../../../shared/game';
import type { Dictionary } from '../../shared/i18n';
import { positionBounds } from '../../shared/timeline';
import { Avatar } from '../../ui/Avatar';
import { Chip } from '../../ui/Chip';
import { Icon } from '../../ui/Icon';
import { InfoScreen } from '../InfoScreen';
import styles from './StealInfo.module.css';

const stealTitleOf = (t: Dictionary, thief: PublicPlayer | undefined, timedOut: boolean): string => {
  if (!thief) {
    return t.stealSomeone;
  }

  return timedOut ? t.stealThiefTimedOut(thief.name) : t.stealingName(thief.name);
};

export const OtherSteals = ({
  t,
  steal,
  thief,
}: {
  t: Dictionary;
  steal: StealWindow;
  thief: PublicPlayer | undefined;
}): ReactNode => {
  const selecting = steal.thief?.selecting ?? false;
  const timedOut = !selecting && !steal.confirmedSelections.some(({ playerId }) => playerId === steal.thief?.playerId);
  const title = stealTitleOf(t, thief, timedOut);

  return (
    <InfoScreen
      data-testid="steal-thief"
      art={
        thief && (
          <Avatar
            avatar={thief.avatar}
            name={thief.name}
            color={thief.color}
            size={112}
            ring="player"
            ringWidth={4}
            glow
            gapWidth={4}
          />
        )
      }
      title={title}
      sub={selecting ? t.stealStill : t.stealSoon}
    />
  );
};

export const StealPassed = ({ t, active }: { t: Dictionary; active: PublicPlayer }): ReactNode => (
  <InfoScreen
    data-testid="steal-passed"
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
    title={t.stealPassedTitle}
    sub={t.stealPassedLead}
  />
);

export const StealDone = ({
  t,
  confirmedSelection,
  active,
}: {
  t: Dictionary;
  /** The position I sent, or null when the time ran out without one. */
  confirmedSelection: number | null;
  active: PublicPlayer;
}): ReactNode =>
  confirmedSelection === null ? (
    <InfoScreen role="status" data-testid="steal-timeout" title={t.stealTimeoutTitle} sub={t.stealTimeout} />
  ) : (
    <InfoScreen
      data-testid="steal-done"
      art={
        <span className={styles.check}>
          <Icon name="check" size={44} strokeWidth={3} />
        </span>
      }
      title={t.stealSaved}
      sub={t.stealSavedLead(t.positionShort(positionBounds(active.timeline, confirmedSelection)))}
    >
      <Chip tone="steal">{t.oneTokenLost}</Chip>
    </InfoScreen>
  );

export const OwnSteal = ({
  t,
  me,
  confirmedSelection,
}: {
  t: Dictionary;
  me: PublicPlayer;
  confirmedSelection: number;
}): ReactNode => (
  <InfoScreen
    data-testid="steal-others"
    art={
      <Avatar avatar={me.avatar} name={me.name} color={me.color} size={88} ring="player" ringWidth={4} gapWidth={4} />
    }
    title={t.stealOwnTitle}
    sub={t.stealOwnLead(t.positionShort(positionBounds(me.timeline, confirmedSelection)))}
  />
);
