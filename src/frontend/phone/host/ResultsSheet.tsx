import type { ReactNode } from 'react';

import type { EndedHostSheetView } from '../../../shared/game';
import { UndoButton } from '../../hostControls/UndoButton';
import { useHostActions } from '../../hostControls/useHostActions';
import { PhoneEndGameButton } from './PhoneEndGameButton';
import styles from './PhoneHostSheet.module.css';
import { SheetProblem } from './SheetProblem';

export const ResultsSheet = ({ sheetView }: { sheetView: EndedHostSheetView }): ReactNode => {
  const hostActions = useHostActions();

  return (
    <>
      <div className={styles.resultsActions}>
        <UndoButton undo={sheetView.undo} hostActions={hostActions} />
        <PhoneEndGameButton from="results" hostActions={hostActions} />
      </div>
      <SheetProblem problem={hostActions.problem} />
    </>
  );
};
