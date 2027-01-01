import { useState, type ReactNode } from 'react';

import type { GameSettings, PublicPlayer, TableView } from '../../../shared/game';
import { useHostControls } from '../../hostControls/hostControls';
import { PlayersDialog } from '../../hostControls/players/PlayersDialog';
import { Button } from '../../ui/Button';
import { PhoneSettingsDialog } from './PhoneSettingsDialog';

/** The two buttons of the Host sheet and the windows they open. */
export const PlayersAndSettings = ({
  players,
  table,
  settings,
}: {
  players: PublicPlayer[];
  table: TableView | null;
  settings: GameSettings;
}): ReactNode => {
  const { t } = useHostControls();
  const [hostWindow, setHostWindow] = useState<'players' | 'settings' | null>(null);
  const closeWindow = (): void => setHostWindow(null);

  return (
    <>
      <Button icon="users" data-testid="host-sheet-players" onClick={() => setHostWindow('players')}>
        {t.playersButton}
      </Button>
      <Button icon="settings" data-testid="host-sheet-settings" onClick={() => setHostWindow('settings')}>
        {t.settings}
      </Button>
      {hostWindow === 'players' && <PlayersDialog players={players} table={table} onClose={closeWindow} />}
      {hostWindow === 'settings' && <PhoneSettingsDialog settings={settings} onClose={closeWindow} />}
    </>
  );
};
