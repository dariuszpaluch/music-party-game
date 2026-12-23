import { createContext, useContext } from 'react';

import type { Dictionary } from '../shared/i18n';
import type { HostSender, PhoneHostAction } from './hostActions';

export type HostControls = { t: Dictionary; sender: HostSender<PhoneHostAction> };

/** Each screen that shows host controls provides its texts and who sends: the TV or the Phone host. */
export const HostControlsContext = createContext<HostControls | null>(null);

/** @throws when no screen above provides the `HostControlsContext`. */
export const useHostControls = (): HostControls => {
  const controls = useContext(HostControlsContext);

  if (!controls) {
    throw new Error('A host control needs a HostControlsContext: it has no sender');
  }

  return controls;
};
