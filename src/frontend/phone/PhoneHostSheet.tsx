import { useEffect, useRef, useState, type ReactNode } from 'react';

import type { HostSheetView, PublicPlayer, TableView } from '../../shared/game';
import type { Dictionary, GameProblem } from '../shared/i18n';
import { useAction } from '../shared/useAction';
import { HostNextButton } from '../tv/game/HostNextButton';
import { hostActionSender, type HostRoute, type PhoneHostAction } from '../tv/hostActions';
import { PlayersDialog } from '../tv/PlayersDialog';
import { SettingsDialog } from '../tv/SettingsDialog';
import { TvLangContext } from '../tv/tvLang';
import { UndoButton } from '../tv/UndoButton';
import { Button } from '../ui/Button';
import styles from './PhoneHostSheet.module.css';
import { PLAYER_KEY_HEADER } from './playerActions';

const PHONE_HOST_BASE = '/api/player/phone-host';
const keepLang = (): void => undefined;

/**
 * The Host sheet of the Phone host: the host actions of the TV, sent with the Player key. A native `<dialog>`; mount
 * it to open it. It closes itself after an action that changes the screen.
 */
export const PhoneHostSheet = ({
  t,
  table,
  players,
  sheetView,
  playerKey,
  onClose,
}: {
  t: Dictionary;
  table: TableView;
  players: PublicPlayer[];
  sheetView: HostSheetView;
  playerKey: string;
  onClose: () => void;
}): ReactNode => {
  const ref = useRef<HTMLDialogElement>(null);
  const action = useAction();
  const [hostWindow, setHostWindow] = useState<'players' | 'settings' | null>(null);
  const route: HostRoute = {
    base: PHONE_HOST_BASE,
    headers: { [PLAYER_KEY_HEADER]: playerKey },
  };
  const send = hostActionSender(route);
  const { paused } = table;
  const canChangeSong = table.turn.step === 'placing' && !paused;
  useEffect(() => {
    if (ref.current && !ref.current.open) {
      ref.current.showModal();
    }
  }, []);

  const sendAndClose = (hostAction: PhoneHostAction): Promise<GameProblem | null> =>
    send(hostAction, sheetView.turnId ?? '').then((refused) => {
      if (!refused) {
        onClose();
      }

      return refused;
    });
  const run = (hostAction: PhoneHostAction) => () => void action.run(() => sendAndClose(hostAction));

  return (
    <dialog
      ref={ref}
      className={styles.sheet}
      aria-labelledby="host-sheet-title"
      data-testid="host-sheet"
      onClose={onClose}
    >
      <TvLangContext.Provider value={{ lang: t.lang, setLang: keepLang }}>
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
          disabled={action.sending}
          onClick={run({ name: 'next' })}
        />
        <div className={styles.actions}>
          <Button
            icon={paused ? 'play' : 'pause'}
            data-testid="pause-toggle"
            disabled={action.sending}
            onClick={run({ name: paused ? 'resume' : 'pause' })}
          >
            {paused ? t.resume : t.pause}
          </Button>
          <UndoButton undo={sheetView.undo} paused={paused} action={action} send={sendAndClose} />
          {canChangeSong && (
            <Button
              icon="skip-forward"
              data-testid="omit-song"
              disabled={action.sending}
              onClick={run({ name: 'omitSong' })}
            >
              {t.omitSong}
            </Button>
          )}
          {canChangeSong && (
            <Button
              icon="rotate-ccw"
              data-testid="repeat-turn"
              disabled={action.sending}
              onClick={run({ name: 'repeatTurn' })}
            >
              {t.repeatTurn}
            </Button>
          )}
          <Button icon="users" data-testid="host-sheet-players" onClick={() => setHostWindow('players')}>
            {t.playersButton}
          </Button>
          <Button icon="settings" data-testid="host-sheet-settings" onClick={() => setHostWindow('settings')}>
            {t.settings}
          </Button>
        </div>
        {action.problem && (
          <p className={styles.problem} role="alert" data-testid="host-sheet-problem">
            {t.gameErrors[action.problem]}
          </p>
        )}
        {hostWindow === 'players' && (
          <PlayersDialog players={players} table={table} route={route} onClose={() => setHostWindow(null)} />
        )}
        {hostWindow === 'settings' && (
          <SettingsDialog
            variant="phone-host"
            settings={sheetView.settings}
            players={players}
            table={table}
            send={send}
            onClose={() => setHostWindow(null)}
          />
        )}
      </TvLangContext.Provider>
    </dialog>
  );
};
