import { useContext, type ReactNode } from 'react';

import { HostControlsContext } from '../../hostControls/hostControls';
import { Button } from '../../ui/Button';
import { usePhoneHost } from './phoneHost';

/** Nothing on the phone of another player. */
export const PhoneHostButton = (): ReactNode => {
  const controls = useContext(HostControlsContext);
  const { openSheet } = usePhoneHost();

  return (
    controls && (
      <Button variant="tonal" size="sm" icon="grid-3x3" data-testid="host-sheet-open" onClick={openSheet}>
        {controls.t.hostSheet}
      </Button>
    )
  );
};
