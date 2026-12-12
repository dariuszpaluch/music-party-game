import { useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';

import { NAME_MAX_LENGTH, type PublicPlayer } from '../../shared/game';
import { DICTIONARY, type JoinProblem } from '../shared/i18n';
import { shapeName } from '../shared/name';
import { useMediaQuery } from '../shared/useMediaQuery';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { Input } from '../ui/Input';
import { addPlayer } from './addPlayer';
import styles from './LobbyPlayers.module.css';

const t = DICTIONARY.pl;

/**
 * "Dodaj gracza bez telefonu": a name field in the lobby. Enter (or "Dodaj") adds the player, same name rules as a
 * phone join; a refusal shows under the field.
 * @returns the form.
 */
const QuickAdd = (): ReactNode => {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<JoinProblem | null>(null);
  const add = (event: FormEvent): void => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    void addPlayer(name).then((refused) => {
      setProblem(refused);
      if (!refused) setName('');
      setBusy(false);
    });
  };
  return (
    <form className={styles.add} onSubmit={add} noValidate>
      <div className={styles.addRow}>
        <Input
          className={styles.addInput}
          size="lg"
          aria-label={t.addNoPhoneTitle}
          data-testid="quick-add-name"
          type="text"
          value={name}
          maxLength={NAME_MAX_LENGTH}
          placeholder={t.quickAddPlaceholder}
          autoComplete="off"
          error={problem ? t.joinErrors[problem] : undefined}
          onChange={(event) => setName(shapeName(event.target.value))}
        />
        <Button type="submit" variant="tonal" size="lg" icon="plus" data-testid="quick-add" disabled={busy}>
          {t.addNoPhone}
        </Button>
      </div>
    </form>
  );
};

/**
 * One player of the lobby: avatar, name and where they play from (a phone, or the host for a player without one).
 * @param props - The player.
 * @returns the card.
 */
const PlayerCard = ({ player, compact }: { player: PublicPlayer; compact: boolean }): ReactNode => (
  <li
    className={styles.card}
    style={{ '--ring': player.color } as CSSProperties}
    data-testid="player-chip"
    data-player-id={player.id}
  >
    <Chip
      className={styles.device}
      tone={player.phone ? 'neutral' : 'yellow'}
      size="sm"
      icon={player.phone ? 'smartphone' : 'user-check'}
      title={player.phone ? t.devicePhoneTitle : t.deviceHostTitle}
      data-testid="player-device"
      data-device={player.phone ? 'phone' : 'host'}
    >
      {!player.phone && t.deviceHost}
    </Chip>
    <Avatar avatar={player.avatar} name={player.name} color={player.color} size={compact ? 64 : 104} />
    <span className={styles.name}>{player.name}</span>
  </li>
);

/**
 * "Przy stole" of the lobby: the count, "Gracze", the quick add field and the player cards. The cards scroll inside
 * their own list when there are more than the screen holds.
 * @param props - The players and what opens the "Gracze" window.
 * @returns the section.
 */
export const LobbyPlayers = ({ players, onManage }: { players: PublicPlayer[]; onManage: () => void }): ReactNode => {
  // A TV lower than the 1080 px of the design: smaller cards, so two rows still fit
  const compact = useMediaQuery('(max-height: 900px)');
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
      <ul className={styles.cards}>
        {players.map((player) => (
          <PlayerCard key={player.id} player={player} compact={compact} />
        ))}
        <li className={styles.waiting}>
          <Icon name="plus" size={40} />
          <span>{t.waiting}</span>
        </li>
      </ul>
    </section>
  );
};
