import { useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';

import { NAME_MAX_LENGTH, type PublicPlayer } from '../../../shared/game';
import type { JoinProblem } from '../../shared/i18n';
import { shapeName } from '../../shared/name';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Icon } from '../../ui/Icon';
import { Input } from '../../ui/Input';
import { useMediaQuery } from '../../ui/useMediaQuery';
import { tvHost } from '../tvHost';
import { useTvText } from '../tvLang';
import styles from './LobbyPlayers.module.css';
import { lobbySizes, type LobbySizes } from './lobbySizes';

const TALL_CARDS_MIN_HEIGHT_PX = 1079;
const SHORT_TV = `(height < ${TALL_CARDS_MIN_HEIGHT_PX}px)`;
const PLUS_SHARE = 0.4;

const QuickAdd = (): ReactNode => {
  const t = useTvText();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<JoinProblem | null>(null);

  const add = (event: FormEvent): void => {
    event.preventDefault();

    if (busy) {
      return;
    }

    setBusy(true);
    void tvHost.addPlayer(name).then((refused) => {
      setProblem(refused);

      if (!refused) {
        setName('');
      }

      setBusy(false);
    });
  };

  return (
    <form className={styles.add} onSubmit={add} noValidate>
      <div className={styles.addRow}>
        <Input
          className={styles.addInput}
          size="lg"
          aria-label={t.addPhonelessTitle}
          data-testid="quick-add-name"
          type="text"
          value={name}
          maxLength={NAME_MAX_LENGTH}
          placeholder={t.quickAddPlaceholder}
          autoComplete="off"
          error={problem ? t.joinErrors[problem] : undefined}
          onChange={(event) => setName(shapeName(event.target.value))}
        />
        <Button type="submit" variant="tonal" size="xl" icon="plus" data-testid="quick-add" disabled={busy}>
          {t.addPhoneless}
        </Button>
      </div>
    </form>
  );
};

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
