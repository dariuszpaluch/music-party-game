import { useState } from 'react';

import type { GameProblem } from '../../shared/i18n';
import type { PhoneHostAction } from '../hostActions';
import { useHostControls } from '../hostControls';

/** Sends a change and shows its refusal in the window. */
export type SendChange = (send: () => Promise<GameProblem | null>) => void;
export type Change = (action: Extract<PhoneHostAction, { name: 'settings' }>) => void;

/** `changeProblem`: the refusal of the last change. `change` sends a setting that the Phone host can change too. */
export const useSettingsChange = (): {
  changeProblem: GameProblem | null;
  sendChange: SendChange;
  change: Change;
} => {
  const { sender } = useHostControls();
  const [changeProblem, setChangeProblem] = useState<GameProblem | null>(null);

  const sendChange: SendChange = (send) => {
    setChangeProblem(null);
    void send().then(setChangeProblem);
  };

  return { changeProblem, sendChange, change: (action) => sendChange(() => sender.send(action)) };
};
