import { useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';

import { NAME_MAX_LENGTH, type PublicPlayer } from '../../shared/game';
import type { JoinProblem } from '../shared/i18n';
import { shapeName } from '../shared/name';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { Input } from '../ui/Input';
import { useMediaQuery } from '../ui/useMediaQuery';
import { addPlayer } from './addPlayer';
import styles from './LobbyPlayers.module.css';
import { lobbySizes, type LobbySizes } from './lobbySizes';
import { useTvText } from './tvLang';

const TALL_CARDS_FIT_9_PLAYERS_FROM_PX = 1066;
const SHORT_TV = `(height < ${TALL_CARDS_FIT_9_PLAYERS_FROM_PX}px)`;
const BARE_ICON_PX = 18;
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
    void addPlayer(name).then((refused) => {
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
  const icon = phone ? 'smartphone' : 'user-check';
  const native = {
    role: 'img',
    title,
    'aria-label': title,
    'data-testid': 'player-device',
    'data-device': phone ? 'phone' : 'phoneless',
  };

  return look === 'icon' ? (
    <span {...native} className={`${styles.device} ${styles.bareIcon}`}>
      <Icon name={icon} size={BARE_ICON_PX} />
    </span>
  ) : (
    <Chip {...native} className={styles.device} tone={phone ? 'neutral' : 'yellow'} size="sm" icon={icon}>
      {!phone && t.devicePhoneless}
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
    <Avatar avatar={player.avatar} name={player.name} color={player.color} size={sizes.avatar} />
    <span className={styles.name}>{player.name}</span>
  </li>
);

export const LobbyPlayers = ({ players, onManage }: { players: PublicPlayer[]; onManage: () => void }): ReactNode => {
  const t = useTvText();
  const sizes = lobbySizes(players.length, useMediaQuery(SHORT_TV) ? 'short' : 'tall');
  const cardVars = {
    '--columns': sizes.columns,
    '--avatar': `${sizes.avatar}px`,
    '--card-top': `${sizes.top}px`,
    '--card-bottom': `${sizes.bottom}px`,
    '--card-space': `${sizes.space}px`,
    '--name-size': `${sizes.name}px`,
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
            <Icon name="plus" size={sizes.avatar * PLUS_SHARE} />
          </span>
          <span className={styles.name}>{t.waiting}</span>
        </li>
      </ul>
    </section>
  );
};
