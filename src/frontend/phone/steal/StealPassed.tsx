import type { ReactNode } from 'react';

import type { PublicPlayer } from '../../../shared/game';
import type { Dictionary } from '../../shared/i18n';
import { Avatar } from '../../ui/Avatar';
import { InfoScreen } from '../InfoScreen';

export const StealPassed = ({ t, active }: { t: Dictionary; active: PublicPlayer }): ReactNode => (
  <InfoScreen
    data-testid="steal-passed"
    art={
      <Avatar
        avatar={active.avatar}
        name={active.name}
        color={active.color}
        size={112}
        ring="player"
        ringWidth={4}
        glow
        gapWidth={4}
      />
    }
    title={t.stealPassedTitle}
    sub={t.stealPassedLead}
  />
);
