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
import { useTvText } from './tvLang';

const SHORT_TV = '(max-height: 900px)';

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

const PlayerCard = ({ player, compact }: { player: PublicPlayer; compact: boolean }): ReactNode => {
  const t = useTvText();

  return (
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
        title={player.phone ? t.devicePhoneTitle : t.devicePhonelessTitle}
        data-testid="player-device"
        data-device={player.phone ? 'phone' : 'phoneless'}
      >
        {!player.phone && t.devicePhoneless}
      </Chip>
      <Avatar avatar={player.avatar} name={player.name} color={player.color} size={compact ? 64 : 104} />
      <span className={styles.name}>{player.name}</span>
    </li>
  );
};

export const LobbyPlayers = ({ players, onManage }: { players: PublicPlayer[]; onManage: () => void }): ReactNode => {
  const t = useTvText();
  const compact = useMediaQuery(SHORT_TV);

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
        <li className={styles.waiting} data-testid="lobby-waiting">
          <Icon name="plus" size={40} />
          <span>{t.waiting}</span>
        </li>
      </ul>
    </section>
  );
};
