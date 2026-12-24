import type { AnimationEvent, ReactNode } from 'react';

import type { PublicPlayer } from '../../../shared/game';
import { medalOf } from '../../shared/medal';
import { Avatar } from '../../ui/Avatar';
import { useTvText } from '../tvLang';
import styles from './PlayerList.module.css';
import type { Podium } from './podium';

const LEADER_AVATAR_PX = 36;
const AVATAR_PX = 30;

export const PodiumSection = ({
  podium: { steps, leaders },
  onEntered,
}: {
  podium: Podium<PublicPlayer>;
  onEntered?: () => void;
}): ReactNode => {
  const t = useTvText();
  const isTied = leaders.length > 1;
  const cards = leaders[0].timeline.length;

  const endEntrance = (event: AnimationEvent): void => {
    if (event.target === event.currentTarget) {
      onEntered?.();
    }
  };

  return (
    <section
      className={onEntered ? `${styles.podium} ${styles.entering}` : styles.podium}
      aria-label={t.podiumLabel}
      data-testid="tv-podium"
      onAnimationEnd={endEntrance}
    >
      <div className={styles.podiumClip}>
        <div className={styles.podiumBody}>
          <ol className={styles.steps}>
            {steps.map(({ player, place }) => (
              <li
                key={player.id}
                className={`${styles.step} ${styles[medalOf(place) ?? 'bronze']}`}
                aria-label={t.podiumStep(place, player.name, player.timeline.length)}
              >
                <Avatar
                  avatar={player.avatar}
                  name={player.name}
                  color={player.color}
                  size={place === 1 ? LEADER_AVATAR_PX : AVATAR_PX}
                  ring={place === 1 ? 'yellow' : undefined}
                  ringGap="var(--surface)"
                />
                <span className={styles.block} aria-hidden="true">
                  {place}
                </span>
              </li>
            ))}
          </ol>
          <div className={styles.lead}>
            <span className={styles.leadLabel}>{isTied ? t.podiumLeaders : t.podiumLeader}</span>
            <span className={styles.leader} data-testid="podium-leader">
              {new Intl.ListFormat(t.lang, { type: 'conjunction' }).format(leaders.map(({ name }) => name))}
            </span>
            <span className={styles.leadCards}>{isTied ? t.podiumCardsEach(cards) : t.endCards(cards)}</span>
          </div>
        </div>
      </div>
    </section>
  );
};
