import { useEffect, useRef, useState, type ReactNode } from 'react';

import type { HostSheetView, PublicPlayer, TableView } from '../../../shared/game';
import { useHostControls } from '../../hostControls/hostControls';
import { HostNextButton } from '../../hostControls/HostNextButton';
import { PlayersDialog } from '../../hostControls/players/PlayersDialog';
import { UndoButton } from '../../hostControls/UndoButton';
import { useHostActions } from '../../hostControls/useHostActions';
import type { ActionResult } from '../../shared/useAction';
import { Button } from '../../ui/Button';
import styles from './PhoneHostSheet.module.css';
import { PhoneSettingsDialog } from './PhoneSettingsDialog';

/**
 * The Host sheet of the Phone host: the host actions that the Phone host may send. A native `<dialog>`; mount it to
 * open it. It closes itself after an action that changes the screen.
 */
export const PhoneHostSheet = ({
  table,
  players,
  sheetView,
  isJudging,
  onClose,
}: {
  table: TableView;
  players: PublicPlayer[];
  sheetView: HostSheetView;
  /** A Verdict is on its way: Next waits for it. */
  isJudging: boolean;
  onClose: () => void;
}): ReactNode => {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useHostControls();
  const hostActions = useHostActions();
  const { actions, can, sending, problem } = hostActions;
  const [hostWindow, setHostWindow] = useState<'players' | 'settings' | null>(null);
  const { paused, turn } = table;
  const canAccept = turn.step === 'revealed' && turn.reveal?.answer?.verdict === 'none';
  useEffect(() => {
    if (ref.current && !ref.current.open) {
      ref.current.showModal();
    }
  }, []);

  const closeAfter = (act: () => Promise<ActionResult>) => () =>
    void act().then((result) => {
      if (result === 'accepted') {
        onClose();
      }
    });

  return (
    <dialog
      ref={ref}
      className={styles.sheet}
      aria-labelledby="host-sheet-title"
      data-testid="host-sheet"
      onClose={onClose}
    >
      <div className={styles.head}>
        <h2 id="host-sheet-title" className={styles.title}>
          {t.hostSheet}
        </h2>
        <span className={styles.lead}>{t.hostSheetLead}</span>
        <Button
          variant="ghost"
          size="sm"
          icon="x"
          aria-label={t.hostSheetClose}
          data-testid="host-sheet-close"
          onClick={() => ref.current?.close()}
        />
      </div>
      <HostNextButton
        view={{ table, players, next: sheetView.next }}
        disabled={sending || isJudging || !can.next}
        onClick={closeAfter(actions.next)}
      />
      {canAccept && (
        <Button
          variant="gold"
          data-testid="host-sheet-accept"
          disabled={isJudging}
          onClick={closeAfter(() => actions.verdict({ accepted: true }))}
        >
          {t.answerAcceptLong}
        </Button>
      )}
      <div className={styles.actions}>
        <Button
          icon={paused ? 'play' : 'pause'}
          data-testid="pause-toggle"
          disabled={sending}
          onClick={closeAfter(paused ? actions.resume : actions.pause)}
        >
          {paused ? t.resume : t.pause}
        </Button>
        <UndoButton undo={sheetView.undo} hostActions={hostActions} onUndone={onClose} />
        <Button
          icon="skip-forward"
          className={styles.omitSong}
          data-testid="omit-song"
          disabled={sending || !can.omitSong}
          onClick={closeAfter(actions.omitSong)}
        >
          {t.omitSong}
        </Button>
        <Button icon="users" data-testid="host-sheet-players" onClick={() => setHostWindow('players')}>
          {t.playersButton}
        </Button>
        <Button icon="settings" data-testid="host-sheet-settings" onClick={() => setHostWindow('settings')}>
          {t.settings}
        </Button>
      </div>
      {problem && (
        <p className={styles.problem} role="alert" data-testid="host-sheet-problem">
          {t.gameErrors[problem]}
        </p>
      )}
      {hostWindow === 'players' && (
        <PlayersDialog players={players} table={table} onClose={() => setHostWindow(null)} />
      )}
      {hostWindow === 'settings' && (
        <PhoneSettingsDialog settings={sheetView.settings} onClose={() => setHostWindow(null)} />
      )}
    </dialog>
  );
};
