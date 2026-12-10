import { useState, type FormEvent, type ReactNode } from 'react';

import { GAME_ERRORS, NAME_MAX_LENGTH, type PublicPlayer, type TableView } from '../../shared/game';
import { DICTIONARY, type GameProblem, type JoinProblem } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import { shapeName } from '../shared/name';
import { PlayerAvatar } from '../shared/PlayerAvatar';
import { addPlayer } from './addPlayer';
import { ConfirmDialog } from './ConfirmDialog';
import { Modal } from './Modal';
import styles from './PlayersDialog.module.css';

const t = DICTIONARY.pl;

/**
 * The "Gracze" window of the host: everyone at the table with a remove button, a form that adds a player without a
 * phone and, during a guessing turn, "Zagraj za gracza". Removing asks first.
 * @param props - Players, the table (null in the lobby), what to do when closed and the play-for button (if any).
 * @returns the dialog.
 */
export const PlayersDialog = ({
  players,
  table,
  onClose,
  onPlayFor,
}: {
  players: PublicPlayer[];
  table: TableView | null;
  onClose: () => void;
  /** Opens "Zagraj za gracza"; absent when the host cannot play for anyone now. */
  onPlayFor?: () => void;
}): ReactNode => {
  const [removing, setRemoving] = useState<PublicPlayer | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<JoinProblem | null>(null);
  const [removeProblem, setRemoveProblem] = useState<GameProblem | null>(null);

  const remove = (player: PublicPlayer): void => {
    setBusy(true);
    void fetch(`/api/host/players/${encodeURIComponent(player.id)}`, { method: 'DELETE' })
      .then(async (res): Promise<GameProblem | null> => {
        if (res.ok) return null;
        const answer = (await res.json().catch(() => ({}))) as { error?: unknown };
        return GAME_ERRORS.find((code) => code === answer.error) ?? 'failed';
      })
      .catch((): GameProblem => 'failed')
      .then((refused) => {
        setRemoveProblem(refused);
        // A removal that went through closes both windows; a refusal stays to show why
        if (!refused) onClose();
      })
      .finally(() => {
        setBusy(false);
        setRemoving(null);
      });
  };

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
    <Modal title={t.playersDialogTitle} onClose={onClose} testId="players-dialog">
      <ul className={styles.list}>
        {players.map((player) => (
          <li key={player.id} className={styles.row} data-testid="dialog-player" data-player-id={player.id}>
            <PlayerAvatar avatar={player.avatar} className={styles.avatar} />
            <span className={styles.name}>{player.name}</span>
            <span className={styles.tags}>
              {table?.turn.playerId === player.id && <span className={styles.tag}>{t.playerNow}</span>}
              {table?.pending.includes(player.id) && <span className={styles.tag}>{t.playerFromNextRound}</span>}
              {!player.phone && <span className={styles.tag}>{t.playerNoPhone}</span>}
            </span>
            <button
              type="button"
              className={styles.remove}
              data-testid="remove-player"
              aria-label={`${t.playerRemove}: ${player.name}`}
              onClick={() => {
                setRemoveProblem(null);
                setRemoving(player);
              }}
            >
              <Icon name="user-minus" size={18} />
              {t.playerRemove}
            </button>
          </li>
        ))}
      </ul>

      {removeProblem && (
        <p className={styles.problem} role="alert" data-testid="remove-problem">
          {t.gameErrors[removeProblem]}
        </p>
      )}

      <form className={styles.add} onSubmit={add} noValidate>
        <label htmlFor="add-player-name" className={styles.addLabel}>
          {t.addNoPhoneTitle}
        </label>
        <div className={styles.addRow}>
          <input
            id="add-player-name"
            className={styles.input}
            data-testid="add-player-name"
            type="text"
            value={name}
            maxLength={NAME_MAX_LENGTH}
            placeholder={t.addNoPhoneName}
            autoComplete="off"
            onChange={(event) => setName(shapeName(event.target.value))}
          />
          <button type="submit" className={styles.ghost} data-testid="add-player" disabled={busy}>
            <Icon name="plus" size={18} />
            {t.addNoPhone}
          </button>
        </div>
        {problem && (
          <p className={styles.problem} role="alert" data-testid="add-player-problem">
            {t.joinErrors[problem]}
          </p>
        )}
      </form>

      <div className={styles.footer}>
        {onPlayFor && (
          <button type="button" className={styles.ghost} data-testid="play-for-open" onClick={onPlayFor}>
            <Icon name="audio-lines" size={18} />
            {t.playFor}
          </button>
        )}
        <button type="button" className={styles.close} data-testid="players-close" onClick={onClose}>
          {t.playersClose}
        </button>
      </div>

      {removing && (
        <ConfirmDialog
          title={t.confirmRemove(removing.name)}
          lead={`${t.confirmRemoveLead}${table?.turn.playerId === removing.id ? ` ${t.confirmRemoveActive}` : ''}`}
          busy={busy}
          onConfirm={() => remove(removing)}
          onCancel={() => setRemoving(null)}
        />
      )}
    </Modal>
  );
};
