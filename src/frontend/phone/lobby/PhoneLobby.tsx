import type { CSSProperties, ReactNode } from 'react';

import { START_TOKENS, type LobbyPlayerView } from '../../../shared/game';
import type { Dictionary } from '../../shared/i18n';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Record } from '../../ui/Record';
import { Tokens } from '../../ui/Tokens';
import styles from './PhoneLobby.module.css';

export const PhoneLobby = ({
  t,
  view,
  onRules,
}: {
  t: Dictionary;
  view: LobbyPlayerView;
  onRules: () => void;
}): ReactNode => (
  <section className={styles.lobby} data-testid="phone-lobby" data-player-id={view.me.id}>
    <div className={styles.me} style={{ '--player': view.me.color } as CSSProperties}>
      <Record size={132} color={view.me.color} player={view.me} avatarClassName={styles.land} />
      <h1 className={styles.title}>{t.joinedTitle}</h1>
      <p className={styles.name} data-testid="my-name">
        {view.me.name}
      </p>
      <p className={styles.wait} role="status">
        {t.joinedLead}
        <i />
        <i />
        <i />
      </p>
    </div>
    <Button variant="tonal" size="lg" full icon="info" onClick={onRules}>
      {t.rulesOpen}
    </Button>
    <div className={styles.startBox}>
      <span className={styles.startLabel}>{t.startShort}</span>
      <span className={styles.startItem}>
        <Icon name="card" size={24} />
        {t.oneCardShort}
      </span>
      <span className={styles.startItem}>
        <Tokens count={START_TOKENS} max={START_TOKENS} size="lg" lang={t.lang} />
        {t.twoTokens}
      </span>
    </div>
    <div className={styles.tableHead}>
      <h2 className={styles.tableTitle}>{t.atTable}</h2>
      <span className={styles.count}>{t.playersCount(view.players.length)}</span>
    </div>
    <ul className={styles.players}>
      {view.players.map((player) => (
        <li
          key={player.id}
          className={player.id === view.me.id ? `${styles.player} ${styles.mine}` : styles.player}
          style={{ '--player': player.color } as CSSProperties}
          data-testid="player-chip"
          data-player-id={player.id}
        >
          <Avatar
            avatar={player.avatar}
            name={player.name}
            color={player.color}
            size={64}
            ring="player"
            ringGap={player.id === view.me.id ? 'var(--raised)' : 'var(--surface)'}
          />
          <span className={styles.playerName}>
            {player.name}
            {player.id === view.me.id && ` ${t.you}`}
          </span>
        </li>
      ))}
    </ul>
  </section>
);
