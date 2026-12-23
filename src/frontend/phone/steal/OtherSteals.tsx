import type { ReactNode } from 'react';

import type { PublicPlayer } from '../../../shared/game';
import type { Dictionary } from '../../shared/i18n';
import { Avatar } from '../../ui/Avatar';
import type { ClaimedSteal } from '../gameScreen';
import { InfoScreen } from '../InfoScreen';

const stealTitleOf = (t: Dictionary, thief: PublicPlayer | undefined, timedOut: boolean): string => {
  if (!thief) {
    return t.stealSomeone;
  }

  return timedOut ? t.stealThiefTimedOut(thief.name) : t.stealingName(thief.name);
};

export const OtherSteals = ({
  t,
  steal,
  thief,
}: {
  t: Dictionary;
  steal: ClaimedSteal;
  thief: PublicPlayer | undefined;
}): ReactNode => {
  const { selecting } = steal.thief;
  const timedOut = !selecting && !steal.confirmedSelections.some(({ playerId }) => playerId === steal.thief.playerId);
  const title = stealTitleOf(t, thief, timedOut);

  return (
    <InfoScreen
      data-testid="steal-thief"
      art={
        thief && (
          <Avatar
            avatar={thief.avatar}
            name={thief.name}
            color={thief.color}
            size={112}
            ring="player"
            ringWidth={4}
            glow
            gapWidth={4}
          />
        )
      }
      title={title}
      sub={selecting ? t.stealStill : t.stealSoon}
    />
  );
};
