import { createContext, useContext } from 'react';

import type { HostActionGroup, HostActions } from '../../hostControls/useHostActions';
import type { ActionResult } from '../../shared/useAction';

export type EndGame = HostActions<'phoneHost'>['endGame'];

type PhoneHost = {
  /** The one group for the Verdict, so Next in the Host sheet can wait for it. */
  verdictActions: HostActionGroup<'phoneHost'>;
  /** The one group for the two buttons of the Intro window. It keeps a refusal when the Intro is gone. */
  introActions: HostActionGroup<'phoneHost'>;
  /** Opens the closed Intro window again too. */
  openSheet: () => void;
  /** Runs `endGame`. When the server takes it, the Host sheet stays open in the Lobby. */
  endGameWithOpenSheet: (endGame: EndGame) => Promise<ActionResult>;
};

export const PhoneHostContext = createContext<PhoneHost | null>(null);

/** @throws outside a `PhoneHostArea`. */
export const usePhoneHost = (): PhoneHost => {
  const phoneHost = useContext(PhoneHostContext);

  if (!phoneHost) {
    throw new Error('A screen with host controls needs a PhoneHostArea');
  }

  return phoneHost;
};
