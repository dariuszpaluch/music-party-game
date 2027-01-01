import type { ReactNode } from 'react';

import type { LobbyHostSheetView, PublicPlayer } from '../../../shared/game';
import styles from './PhoneHostSheet.module.css';
import { PlayersAndSettings } from './PlayersAndSettings';
import { SheetMusic } from './SheetMusic';

export const LobbySheet = ({
  players,
  sheetView,
}: {
  players: PublicPlayer[];
  sheetView: LobbyHostSheetView;
}): ReactNode => (
  <>
    <SheetMusic version={sheetView.hostDataVersions.music} />
    <div className={styles.actions}>
      <PlayersAndSettings players={players} table={null} settings={sheetView.settings} />
    </div>
  </>
);
