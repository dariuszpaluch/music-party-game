import { useState, type FormEvent, type ReactNode } from 'react';

import { GAME_ERRORS, NAME_MAX_LENGTH, type PublicPlayer, type TableView } from '../../shared/game';
import type { GameProblem, JoinProblem } from '../shared/i18n';
import { shapeName } from '../shared/name';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Input } from '../ui/Input';
import { addPlayer } from './addPlayer';
import { ConfirmDialog } from './ConfirmDialog';
import { TV_ROUTE, type HostRoute } from './hostActions';
import { Modal } from './Modal';
import styles from './PlayersDialog.module.css';
import { useTvText } from './tvLang';

export const PlayersDialog = ({
  players,
  table,
  route = TV_ROUTE,
  onClose,
}: {
  players: PublicPlayer[];
  table: TableView | null;
  route?: HostRoute;
  onClose: () => void;
}): ReactNode => {
  const t = useTvText();
  const [removing, setRemoving] = useState<PublicPlayer | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<JoinProblem | null>(null);
  const [removeProblem, setRemoveProblem] = useState<GameProblem | null>(null);

  const remove = (player: PublicPlayer): void => {
    setBusy(true);
    void fetch(`${route.base}/players/${encodeURIComponent(player.id)}`, { method: 'DELETE', headers: route.headers })
      .then(async (res): Promise<GameProblem | null> => {
        if (res.ok) {
          return null;
        }

        const answer = (await res.json().catch(() => ({}))) as { error?: unknown };

        return GAME_ERRORS.find((code) => code === answer.error) ?? 'failed';
      })
      .catch((): GameProblem => 'failed')
      .then((refused) => {
        setRemoveProblem(refused);

        if (!refused) {
          onClose();
        }
      })
      .finally(() => {
        setBusy(false);
        setRemoving(null);
      });
  };

  const add = (event: FormEvent): void => {
    event.preventDefault();

    if (busy) {
      return;
    }

    setBusy(true);
    void addPlayer(name, route).then((refused) => {
      setProblem(refused);

      if (!refused) {
        setName('');
      }

      setBusy(false);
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
                setRemoveProblem(null);
                setRemoving(player);
              }}
            >
              {t.playerRemove}
            </Button>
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
            error={problem ? t.joinErrors[problem] : undefined}
            onChange={(event) => setName(shapeName(event.target.value))}
          />
          <Button type="submit" variant="secondary" icon="plus" data-testid="add-player" disabled={busy}>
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
          busy={busy}
          onConfirm={() => remove(removing)}
          onCancel={() => setRemoving(null)}
        />
      )}
    </Modal>
  );
};
