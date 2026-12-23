import type { ReactNode } from 'react';

import type { PublicPlayer, RevealView } from '../../../../shared/game';
import { Avatar } from '../../../ui/Avatar';
import { Chip } from '../../../ui/Chip';
import { NeonSign } from '../../../ui/NeonSign';
import { useTvText } from '../../tvLang';
import styles from './RevealMain.module.css';

const STEAL_SIGN_DELAY_S = 0.4;

export const StealResult = ({ reveal, players }: { reveal: RevealView; players: PublicPlayer[] }): ReactNode => {
  const t = useTvText();
  const { steals, stolenBy } = reveal;

  if (!steals.length) {
    return null;
  }

  const losers = steals.map((steal) => players.find(({ id }) => id === steal.playerId)).filter((p) => p !== undefined);
  const thiefFirstRows = [...losers.filter(({ id }) => id === stolenBy), ...losers.filter(({ id }) => id !== stolenBy)];
  const title = reveal.outcome === 'right' ? t.stealFailedTitle : t.stealNobodyTitle;

  return (
    <div className={styles.stealPanel} data-testid="reveal-steal" data-stolen-by={stolenBy ?? 'none'}>
      {!stolenBy && (
        <div className={styles.resultHead}>
          <span className={styles.dot} />
          <span className={styles.resultName} data-testid="reveal-steal-title">
            {title}
          </span>
        </div>
      )}
      <ul className={styles.lost}>
        {thiefFirstRows.map((loser) => {
          const thief = loser.id === stolenBy;

          return (
            <li key={loser.id} className={styles.lostItem} data-testid="reveal-token-lost">
              <Avatar
                avatar={loser.avatar}
                name={loser.name}
                color={loser.color}
                size={36}
                ring={thief ? 'steal' : undefined}
                ringGap="var(--surface)"
              />
              <span
                className={thief ? styles.thiefName : styles.lostName}
                data-testid={thief ? 'reveal-steal-title' : undefined}
              >
                {loser.name}
              </span>
              {thief && (
                <NeonSign lang={t.lang} tone="steal" word="steals" mode="tube" size={20} delay={STEAL_SIGN_DELAY_S} />
              )}
              <span className={styles.lostToken}>
                <Chip tone="yellow" icon="x">
                  {t.oneTokenLost}
                </Chip>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
};
