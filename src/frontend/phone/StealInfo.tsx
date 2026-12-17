import type { ReactNode } from 'react';

import type { PublicPlayer, StealWindow } from '../../shared/game';
import type { Dictionary } from '../shared/i18n';
import { gapBounds } from '../shared/timeline';
import { Avatar } from '../ui/Avatar';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { InfoScreen } from './InfoScreen';
import styles from './StealInfo.module.css';

const stealTitleOf = (t: Dictionary, thief: PublicPlayer | undefined, timedOut: boolean): string => {
  if (!thief) {
    return t.stealSomeone;
  }

  return timedOut ? t.stealThiefTimedOut(thief.name) : t.stealingName(thief.name);
};

/** While the thief picks the window stands still; once the pick is sent it runs on. A thief who ran out of time without a pick is not shown as stealing. */
export const OtherSteals = ({
  t,
  steal,
  thief,
}: {
  t: Dictionary;
  steal: StealWindow;
  thief: PublicPlayer | undefined;
}): ReactNode => {
  const picking = steal.thief?.picking ?? false;
  const timedOut = !picking && !steal.picks.some(({ playerId }) => playerId === steal.thief?.playerId);
  const title = stealTitleOf(t, thief, timedOut);

  return (
    <InfoScreen
      data-testid="steal-challenger"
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
      sub={picking ? t.stealStill : t.stealSoon}
    />
  );
};

/** The pass is final: no way back. */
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

/** A thief whose time ran out without a pick gets its own message and no check. */
export const StealDone = ({
  t,
  pick,
  active,
}: {
  t: Dictionary;
  /** The gap I sent, or null when the time ran out without one. */
  pick: number | null;
  active: PublicPlayer;
}): ReactNode =>
  pick === null ? (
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
      sub={t.stealSavedLead(t.gapShort(gapBounds(active.timeline, pick)))}
    >
      <Chip tone="steal">{t.oneTokenLost}</Chip>
    </InfoScreen>
  );

export const OwnSteal = ({ t, me, lockedGap }: { t: Dictionary; me: PublicPlayer; lockedGap: number }): ReactNode => (
  <InfoScreen
    data-testid="steal-others"
    art={
      <Avatar avatar={me.avatar} name={me.name} color={me.color} size={88} ring="player" ringWidth={4} gapWidth={4} />
    }
    title={t.stealOwnTitle}
    sub={t.stealOwnLead(t.gapShort(gapBounds(me.timeline, lockedGap)))}
  />
);
