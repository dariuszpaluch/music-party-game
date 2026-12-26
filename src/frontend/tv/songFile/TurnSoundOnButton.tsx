import type { ReactNode } from 'react';

import { Button } from '../../ui/Button';
import { useTvText } from '../tvLang';

type TurnSoundOnButtonProps = { onClick: () => void; disabled?: boolean };

export const TurnSoundOnButton = ({ onClick, disabled }: TurnSoundOnButtonProps): ReactNode => (
  <Button variant="primary" icon="volume-2" data-testid="turn-sound-on" disabled={disabled} onClick={onClick}>
    {useTvText().turnSoundOn}
  </Button>
);
