import type { CSSProperties, ReactNode } from 'react';

import type { PublicPlayer } from '../../../shared/game';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Icon } from '../../ui/Icon';
import { useMediaQuery } from '../../ui/useMediaQuery';
import { useTvText } from '../tvLang';
import styles from './LobbyPlayers.module.css';
import { lobbySizes, type LobbySizes } from './lobbySizes';
import { QuickAdd } from './QuickAdd';

const TALL_CARDS_MIN_HEIGHT_PX = 1079;
const SHORT_TV = `(height < ${TALL_CARDS_MIN_HEIGHT_PX}px)`;
const PLUS_SHARE = 0.4;

const Device = ({ phone, look }: { phone: boolean; look: LobbySizes['device'] }): ReactNode => {
  const t = useTvText();
  const title = phone ? t.devicePhoneTitle : t.devicePhonelessTitle;

  return (
    <Chip
      role="img"
      title={title}
      aria-label={title}
      className={styles.device}
      tone={phone ? 'neutral' : 'yellow'}
      size={look === 'icon' ? 'icon' : 'sm'}
      icon={phone ? 'smartphone' : 'user-check'}
      data-testid="player-device"
      data-device={phone ? 'phone' : 'phoneless'}
    >
      {look === 'chip' && !phone && t.devicePhoneless}
    </Chip>
  );
};

const PlayerCard = ({ player, sizes }: { player: PublicPlayer; sizes: LobbySizes }): ReactNode => (
  <li
    className={styles.card}
    style={{ '--ring': player.color } as CSSProperties}
    data-testid="player-chip"
    data-player-id={player.id}
  >
    <Device phone={player.phone} look={sizes.device} />
    <Avatar avatar={player.avatar} name={player.name} color={player.color} size={sizes.avatarSize} />
    <span className={styles.name}>{player.name}</span>
  </li>
);

export const LobbyPlayers = ({ players, onManage }: { players: PublicPlayer[]; onManage: () => void }): ReactNode => {
  const t = useTvText();
  const sizes = lobbySizes(players.length, useMediaQuery(SHORT_TV) ? 'short' : 'tall');
  const cardVars = {
    '--columns': sizes.columns,
    '--avatar': `${sizes.avatarSize}px`,
    '--card-top': `${sizes.paddingTop}px`,
    '--card-bottom': `${sizes.paddingBottom}px`,
    '--card-space': `${sizes.avatarNameSpace}px`,
    '--name-size': `${sizes.nameFontSize}px`,
  } as CSSProperties;

  return (
    <section className={styles.table} aria-labelledby="table-title">
      <div className={styles.head}>
        <h2 id="table-title" className={styles.title}>
          {t.atTable}
        </h2>
        <span className={styles.count} data-testid="player-count">
          {t.playersWaiting(players.length)}
        </span>
        <Button
          variant="secondary"
          icon="users"
          className={styles.manage}
          data-testid="players-open"
          onClick={onManage}
        >
          {t.playersButton}
        </Button>
      </div>
      <QuickAdd />
      <ul className={`${styles.cards} ${styles[sizes.density]}`} style={cardVars}>
        {players.map((player) => (
          <PlayerCard key={player.id} player={player} sizes={sizes} />
        ))}
        <li className={`${styles.card} ${styles.waiting}`} data-testid="lobby-waiting">
          <span className={styles.freePlace}>
            <Icon name="plus" size={sizes.avatarSize * PLUS_SHARE} />
          </span>
          <span className={styles.name}>{t.waiting}</span>
        </li>
      </ul>
    </section>
  );
};
