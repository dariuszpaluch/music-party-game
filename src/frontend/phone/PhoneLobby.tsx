import type { ReactNode } from 'react';
import type { PlayerView } from '../../shared/game';
import type { Dictionary } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import { PlayerChip } from '../shared/PlayerChip';
import styles from './PhoneLobby.module.css';

/**
 * Phone after the join, until the host starts: the own seat and who else is at the table. No design board for it;
 * it reuses the join screen's type and the host's player chips.
 * @param props - Texts and the player view.
 * @returns the lobby.
 */
export const PhoneLobby = ({ t, view }: { t: Dictionary; view: PlayerView }): ReactNode => (
  <section className={styles.lobby} data-testid="phone-lobby" data-player-id={view.me.id}>
    <div className={styles.intro}>
      <span className={styles.badge} style={{ background: view.me.color }}>
        <Icon name="check" size={28} strokeWidth={3} />
      </span>
      <h1 className={styles.title}>{t.joinedTitle}</h1>
      <p className={styles.me} data-testid="my-name">
        {view.me.name}
      </p>
      <p className={styles.lead}>{t.joinedLead}</p>
    </div>
    <div className={styles.table}>
      <h2 className={styles.tableTitle}>{t.atTable}</h2>
      <ul className={styles.chips}>
        {view.players.map((player) => (
          <PlayerChip key={player.id} player={player} />
        ))}
      </ul>
    </div>
  </section>
);
