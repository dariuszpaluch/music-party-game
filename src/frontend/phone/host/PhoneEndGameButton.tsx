import type { ReactNode } from 'react';

import { EndGameButton } from '../../hostControls/EndGameButton';
import type { HostActionGroup } from '../../hostControls/useHostActions';
import { usePhoneHost } from './phoneHost';

/** `hostActions`: the group of the window, which shows the refusal. */
export const PhoneEndGameButton = ({
  from,
  hostActions: { actions, sending },
}: {
  from: 'results' | 'game';
  hostActions: HostActionGroup<'phoneHost'>;
}): ReactNode => {
  const { endGameWithOpenSheet } = usePhoneHost();

  return <EndGameButton from={from} isSending={sending} endGame={() => endGameWithOpenSheet(actions.endGame)} />;
};
