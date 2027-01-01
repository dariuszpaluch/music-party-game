import type { ReactNode } from 'react';

import { useHostControls } from '../../hostControls/hostControls';
import type { GameProblem } from '../../shared/i18n';
import { InfoScreen } from '../InfoScreen';
import { WindowAboveSheet } from './WindowAboveSheet';

/** Says why the server refused an action whose own window is gone. */
export const RefusalWindow = ({ problem, onClose }: { problem: GameProblem; onClose: () => void }): ReactNode => {
  const { t } = useHostControls();

  return (
    <WindowAboveSheet label={t.gameErrors[problem]} onClose={onClose}>
      <InfoScreen role="alert" title={t.gameErrors[problem]} />
    </WindowAboveSheet>
  );
};
