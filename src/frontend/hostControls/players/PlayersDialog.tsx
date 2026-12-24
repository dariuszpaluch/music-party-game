import { useState, type FormEvent, type ReactNode } from 'react';

import { NAME_MAX_LENGTH, type PublicPlayer, type TableView } from '../../../shared/game';
import { shapeName } from '../../shared/name';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Input } from '../../ui/Input';
import { Modal } from '../../ui/Modal';
import { ConfirmDialog } from '../ConfirmDialog';
import { useHostControls } from '../hostControls';
import { useHostActions } from '../useHostActions';
import styles from './PlayersDialog.module.css';

export const PlayersDialog = ({
  players,
  table,
  onClose,
}: {
  players: PublicPlayer[];
  table: TableView | null;
  onClose: () => void;
}): ReactNode => {
  const { t } = useHostControls();
  const { actions, sending, problem, joinProblem, clearProblem } = useHostActions();
  const [removing, setRemoving] = useState<PublicPlayer | null>(null);
  const [name, setName] = useState('');

  const remove = (player: PublicPlayer): void =>
    void actions.removePlayer({ playerId: player.id }).then((result) => {
      if (result === 'busy') {
        return;
      }

      setRemoving(null);

      if (result === 'accepted') {
        onClose();
      }
    });

  const add = (event: FormEvent): void => {
    event.preventDefault();
    void actions.addPlayer({ name }).then((result) => {
      if (result === 'accepted') {
        setName('');
      }
    });
  };

  return (
    <Modal title={t.playersDialogTitle} onClose={onClose} testId="players-dialog">
      <ul className={styles.list}>
        {players.map((player) => (
          <li key={player.id} className={styles.row} data-testid="dialog-player" data-player-id={player.id}>
            <Avatar avatar={player.avatar} name={player.name} color={player.color} size={52} />
            <span className={styles.name}>{player.name}</span>
            <span className={styles.tags}>
              {table?.turn.playerId === player.id && (
                <Chip tone="yellow" size="sm">
                  {t.playerNow}
                </Chip>
              )}
              {table?.turnSkip.includes(player.id) && <Chip size="sm">{t.playerFromNextRound}</Chip>}
              {!player.phone && <Chip size="sm">{t.playerPhoneless}</Chip>}
            </span>
            <Button
              variant="danger"
              outline
              icon="user-minus"
              data-testid="remove-player"
              aria-label={`${t.playerRemove}: ${player.name}`}
              onClick={() => {
                clearProblem();
                setRemoving(player);
              }}
            >
              {t.playerRemove}
            </Button>
          </li>
        ))}
      </ul>

      {problem && (
        <p className={styles.problem} role="alert" data-testid="remove-problem">
          {t.gameErrors[problem]}
        </p>
      )}

      <form className={styles.add} onSubmit={add} noValidate>
        <label htmlFor="add-player-name" className={styles.addLabel}>
          {t.addPhonelessTitle}
        </label>
        <div className={styles.addRow}>
          <Input
            id="add-player-name"
            className={styles.addInput}
            tone="panel"
            data-testid="add-player-name"
            type="text"
            value={name}
            maxLength={NAME_MAX_LENGTH}
            placeholder={t.addPhonelessName}
            autoComplete="off"
            error={joinProblem ? t.joinErrors[joinProblem] : undefined}
            onChange={(event) => setName(shapeName(event.target.value))}
          />
          <Button type="submit" variant="secondary" icon="plus" data-testid="add-player" disabled={sending}>
            {t.addPhoneless}
          </Button>
        </div>
      </form>

      <div className={styles.footer}>
        <Button variant="primary" data-testid="players-close" onClick={onClose}>
          {t.playersClose}
        </Button>
      </div>

      {removing && (
        <ConfirmDialog
          title={t.confirmRemove(removing.name)}
          lead={`${t.confirmRemoveLead}${table?.turn.playerId === removing.id ? ` ${t.confirmRemoveActive}` : ''}`}
          busy={sending}
          onConfirm={() => remove(removing)}
          onCancel={() => setRemoving(null)}
        />
      )}
    </Modal>
  );
};
