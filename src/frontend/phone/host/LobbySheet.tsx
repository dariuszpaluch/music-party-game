import type { ReactNode } from 'react';

import type { LobbyHostSheetView, PublicPlayer } from '../../../shared/game';
import { CollectionPicker } from '../../hostControls/collections/CollectionPicker';
import { useCollections } from '../../hostControls/collections/useCollections';
import { useMusic } from '../../hostControls/music/useMusic';
import { TargetSlider } from '../../hostControls/settings/TargetSlider';
import { startMissing } from '../../hostControls/start/startMissing';
import { useHostActions } from '../../hostControls/useHostActions';
import styles from './PhoneHostSheet.module.css';
import { PlayersAndSettings } from './PlayersAndSettings';
import { SheetMusic } from './SheetMusic';
import { SheetProblem } from './SheetProblem';
import { SheetStart } from './SheetStart';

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
  const music = useMusic(sheetView.hostDataVersions.music);
  const { actions, problem } = useHostActions();

  return (
    <>
      <CollectionPicker collections={collections} />
      <TargetSlider target={target} changeTarget={actions.changeTarget} />
      <SheetProblem problem={problem} />
      <SheetMusic music={music} />
      <div className={styles.actions}>
        <PlayersAndSettings players={players} table={null} settings={sheetView.settings} />
      </div>
      <SheetStart
        missing={startMissing({ collections: collections.status, music: music.status, players: players.length })}
        introId={sheetView.introId}
      />
    </>
  );
};
