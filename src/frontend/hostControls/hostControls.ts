import { createContext, useContext } from 'react';

import type { Dictionary } from '../shared/i18n';

/** `turnId`: the Turn that the screen shows, null outside a game. */
type ScreenOfHost = { t: Dictionary; turnId: string | null };

export type TvControls = ScreenOfHost & { sender: 'tv' };
export type HostControls = TvControls | (ScreenOfHost & { sender: 'phoneHost'; playerKey: string });

/** The TV and the phone of the Phone host each provide it once. Null: this screen may not send host actions. */
export const HostControlsContext = createContext<HostControls | null>(null);

/** @throws when no screen above provides the `HostControlsContext`. */
export const useHostControls = (): HostControls => {
  const controls = useContext(HostControlsContext);

  if (!controls) {
    throw new Error('A host control needs a HostControlsContext: it has no sender');
  }

  return controls;
};
