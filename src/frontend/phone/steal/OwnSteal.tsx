import type { ReactNode } from 'react';

import type { PublicPlayer } from '../../../shared/game';
import type { Dictionary } from '../../shared/i18n';
import { positionBounds } from '../../shared/timeline';
import { Avatar } from '../../ui/Avatar';
import { InfoScreen } from '../InfoScreen';

export const OwnSteal = ({
  t,
  me,
  confirmedSelection,
}: {
  t: Dictionary;
  me: PublicPlayer;
  confirmedSelection: number;
}): ReactNode => (
  <InfoScreen
    data-testid="steal-others"
    art={
      <Avatar avatar={me.avatar} name={me.name} color={me.color} size={88} ring="player" ringWidth={4} gapWidth={4} />
    }
    title={t.stealOwnTitle}
    sub={t.stealOwnLead(t.positionShort(positionBounds(me.timeline, confirmedSelection)))}
  />
);
