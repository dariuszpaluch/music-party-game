import type { ReactNode } from 'react';

import type { PlayingHostSheetView, PublicPlayer, TableView } from '../../../shared/game';
import { useHostControls } from '../../hostControls/hostControls';
import { HostNextButton } from '../../hostControls/HostNextButton';
import { useMusic } from '../../hostControls/music/useMusic';
import { UndoButton } from '../../hostControls/UndoButton';
import { useHostActions } from '../../hostControls/useHostActions';
import type { ActionResult } from '../../shared/useAction';
import { Button } from '../../ui/Button';
import styles from './PhoneHostSheet.module.css';
import { PlayersAndSettings } from './PlayersAndSettings';
import { SheetMusic } from './SheetMusic';
import { SheetProblem } from './SheetProblem';

export const GameSheet = ({
  table,
  players,
  sheetView,
  isJudging,
  onClose,
}: {
  table: TableView;
  players: PublicPlayer[];
  sheetView: PlayingHostSheetView;
  isJudging: boolean;
  /** Runs after an action that changes the screen. */
  onClose: () => void;
}): ReactNode => {
  const { t } = useHostControls();
  const hostActions = useHostActions();
  const music = useMusic(sheetView.hostDataVersions.music);
  const { actions, can, sending, problem } = hostActions;
  const { paused, turn } = table;
  const canAccept = turn.step === 'revealed' && turn.reveal?.answer?.verdict === 'none';

  const closeAfter = (act: () => Promise<ActionResult>) => () =>
    void act().then((result) => {
      if (result === 'accepted') {
        onClose();
      }
    });

  return (
    <>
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
        <PlayersAndSettings players={players} table={table} settings={sheetView.settings} />
      </div>
      <SheetProblem problem={problem} />
      <SheetMusic music={music} />
    </>
  );
};
