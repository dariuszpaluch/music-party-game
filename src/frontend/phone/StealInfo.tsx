import type { ReactNode } from 'react';

import type { PublicPlayer, StealWindow } from '../../shared/game';
import type { Dictionary } from '../shared/i18n';
import { gapBounds } from '../shared/timeline';
import { Avatar } from '../ui/Avatar';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { InfoScreen } from './InfoScreen';
import styles from './StealInfo.module.css';

/**
 * Someone else steals (canvas `Phone-Mini-A-osteal`, also on the active player's phone): the thief's avatar with a ring
 * in their colour, "Y kradnie" and what happens next. While the thief picks the window stands still; once the pick is
 * sent it runs on. A thief who ran out of time without a pick is not shown as stealing.
 * @param props - Texts, the window and the thief's seat (missing when they left the table).
 * @returns the screen.
 */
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
  const title = !thief ? t.stealSomeone : timedOut ? t.stealThiefTimedOut(thief.name) : t.stealingName(thief.name);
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

/**
 * After "Nie kradnę" (canvas `Phone-Mini`, layout `info`): the active player's avatar and the wait for the reveal. There
 * is no way back: the pass is final.
 * @param props - Texts and the active player.
 * @returns the screen.
 */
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

/**
 * My steal is paid and waits (canvas `Phone-Mini-A-sdone`): a check icon, "Kradzież zapisana", my place and the chip
 * "-1 żeton". A thief whose time ran out without a pick gets its own message and no check.
 * @param props - Texts, my pick (null when the time ran out) and the active player (the gap names come from their timeline).
 * @returns the screen.
 */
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

/**
 * The active player while the others may steal: "Czy ktoś ukradnie?" and their own locked gap.
 * @param props - Texts, my seat (the active player) and the gap I locked in.
 * @returns the screen.
 */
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
