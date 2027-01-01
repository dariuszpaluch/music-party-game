import { useEffect, useRef, type ReactNode } from 'react';

import type { PlayerView } from '../../../shared/game';
import { useHostControls } from '../../hostControls/hostControls';
import { Button } from '../../ui/Button';
import { GameSheet } from './GameSheet';
import { LobbySheet } from './LobbySheet';
import styles from './PhoneHostSheet.module.css';
import { ResultsSheet } from './ResultsSheet';

type PhoneHostSheetProps = {
  view: PlayerView;
  /** A Verdict is on its way: Next waits for it. */
  isJudging: boolean;
  onClose: () => void;
};

const SheetContent = ({ view, isJudging, onClose }: PhoneHostSheetProps): ReactNode => {
  switch (view.phase) {
    case 'lobby':
      return view.phoneHost && <LobbySheet players={view.players} target={view.target} sheetView={view.phoneHost} />;
    case 'playing':
      return (
        view.phoneHost && (
          <GameSheet
            table={view.table}
            players={view.players}
            sheetView={view.phoneHost}
            isJudging={isJudging}
            onClose={onClose}
          />
        )
      );
    case 'ended':
      return view.phoneHost && <ResultsSheet sheetView={view.phoneHost} />;
  }
};

/**
 * The Host sheet of the Phone host: the host actions that the Phone host may send in this phase. A native `<dialog>`;
 * mount it to open it. It asks to close after an action that changes the screen.
 */
export const PhoneHostSheet = (props: PhoneHostSheetProps): ReactNode => {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useHostControls();
  useEffect(() => {
    if (ref.current && !ref.current.open) {
      ref.current.showModal();
    }
  }, []);

  return (
    <dialog
      ref={ref}
      className={styles.sheet}
      aria-labelledby="host-sheet-title"
      data-testid="host-sheet"
      onClose={(event) => event.target === event.currentTarget && props.onClose()}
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
      <SheetContent {...props} />
    </dialog>
  );
};
