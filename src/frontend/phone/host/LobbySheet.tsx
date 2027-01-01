import type { ReactNode } from 'react';

import type { LobbyHostSheetView, PublicPlayer } from '../../../shared/game';
import { CollectionPicker } from '../../hostControls/collections/CollectionPicker';
import { useCollections } from '../../hostControls/collections/useCollections';
import { TargetSlider } from '../../hostControls/settings/TargetSlider';
import { useHostActions } from '../../hostControls/useHostActions';
import styles from './PhoneHostSheet.module.css';
import { PlayersAndSettings } from './PlayersAndSettings';
import { SheetMusic } from './SheetMusic';
import { SheetProblem } from './SheetProblem';

export const LobbySheet = ({
  players,
  target,
  sheetView,
}: {
  players: PublicPlayer[];
  target: number;
  sheetView: LobbyHostSheetView;
}): ReactNode => {
  const collections = useCollections(sheetView.hostDataVersions.collections);
  const { actions, problem } = useHostActions();

  return (
    <>
      <CollectionPicker collections={collections} />
      <TargetSlider target={target} changeTarget={actions.changeTarget} />
      <SheetProblem problem={problem} />
      <SheetMusic version={sheetView.hostDataVersions.music} />
      <div className={styles.actions}>
        <PlayersAndSettings players={players} table={null} settings={sheetView.settings} />
      </div>
    </>
  );
};
