import type { ReactNode } from 'react';

import type { LobbyHostSheetView, PublicPlayer } from '../../../shared/game';
import styles from './PhoneHostSheet.module.css';
import { PlayersAndSettings } from './PlayersAndSettings';

export const LobbySheet = ({
  players,
  sheetView,
}: {
  players: PublicPlayer[];
  sheetView: LobbyHostSheetView;
}): ReactNode => (
  <div className={styles.actions}>
    <PlayersAndSettings players={players} table={null} settings={sheetView.settings} />
  </div>
);
