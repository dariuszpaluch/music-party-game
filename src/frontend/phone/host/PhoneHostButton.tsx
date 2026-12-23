import { useState, type ReactNode } from 'react';

import type { HostSheetView, PublicPlayer, TableView } from '../../../shared/game';
import { useHostControls } from '../../hostControls/hostControls';
import { Button } from '../../ui/Button';
import { PhoneHostSheet } from './PhoneHostSheet';

/** The "Host" button and the Host sheet that it opens. */
export const PhoneHostButton = (props: {
  table: TableView;
  players: PublicPlayer[];
  sheetView: HostSheetView;
}): ReactNode => {
  const { t } = useHostControls();
  const [isSheetOpen, setIsSheetOpen] = useState(false);

  return (
    <>
      <Button
        variant="tonal"
        size="sm"
        icon="grid-3x3"
        data-testid="host-sheet-open"
        onClick={() => setIsSheetOpen(true)}
      >
        {t.hostSheet}
      </Button>
      {isSheetOpen && <PhoneHostSheet {...props} onClose={() => setIsSheetOpen(false)} />}
    </>
  );
};
