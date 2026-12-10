import { useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';

import { NAME_MAX_LENGTH, type PublicPlayer } from '../../shared/game';
import { DICTIONARY, type JoinProblem } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import { shapeName } from '../shared/name';
import { PlayerAvatar } from '../shared/PlayerAvatar';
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
      <label htmlFor="quick-add" className={styles.srOnly}>
        {t.addNoPhoneTitle}
      </label>
      <div className={styles.addRow}>
        <input
          id="quick-add"
          className={styles.input}
          data-testid="quick-add-name"
          type="text"
          value={name}
          maxLength={NAME_MAX_LENGTH}
          placeholder={t.quickAddPlaceholder}
          autoComplete="off"
          onChange={(event) => setName(shapeName(event.target.value))}
        />
        <button type="submit" className={styles.addButton} data-testid="quick-add" disabled={busy}>
          <Icon name="plus" size={18} strokeWidth={2.5} />
          {t.addNoPhone}
        </button>
      </div>
      {problem && (
        <p className={styles.problem} role="alert" data-testid="quick-add-problem">
          {t.joinErrors[problem]}
        </p>
      )}
    </form>
  );
};

/**
 * One player of the lobby: avatar, name and where they play from (a phone, or the host for a player without one).
 * @param props - The player.
 * @returns the card.
 */
const PlayerCard = ({ player }: { player: PublicPlayer }): ReactNode => (
  <li
    className={styles.card}
    style={{ '--ring': player.color } as CSSProperties}
    data-testid="player-chip"
    data-player-id={player.id}
  >
    <span
      className={player.phone ? styles.device : `${styles.device} ${styles.hosted}`}
      title={player.phone ? t.devicePhoneTitle : t.deviceHostTitle}
      data-testid="player-device"
      data-device={player.phone ? 'phone' : 'host'}
    >
      <Icon name={player.phone ? 'smartphone' : 'user-check'} size={14} strokeWidth={2.2} />
      {!player.phone && t.deviceHost}
    </span>
    <PlayerAvatar avatar={player.avatar} className={styles.avatar} />
    <span className={styles.name}>{player.name}</span>
  </li>
);

/**
 * "Przy stole" of the lobby: the count, "Gracze", the quick add field and the player cards. The cards scroll inside
 * their own list when there are more than the screen holds.
 * @param props - The players and what opens the "Gracze" window.
 * @returns the section.
 */
export const LobbyPlayers = ({ players, onManage }: { players: PublicPlayer[]; onManage: () => void }): ReactNode => (
  <section className={styles.table} aria-labelledby="table-title">
    <div className={styles.head}>
      <h2 id="table-title" className={styles.title}>
        {t.atTable}
      </h2>
      <span className={styles.count} data-testid="player-count">
        {t.playersWaiting(players.length)}
      </span>
      <button type="button" className={styles.manage} data-testid="players-open" onClick={onManage}>
        <Icon name="users" size={18} />
        {t.playersButton}
      </button>
    </div>
    <QuickAdd />
    <ul className={styles.cards}>
      {players.map((player) => (
        <PlayerCard key={player.id} player={player} />
      ))}
      <li className={styles.waiting}>
        <Icon name="plus" size={40} />
        <span>{t.waiting}</span>
      </li>
    </ul>
  </section>
);
