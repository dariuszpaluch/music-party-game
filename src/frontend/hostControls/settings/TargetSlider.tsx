import type { ReactNode } from 'react';

import { MAX_TARGET, MIN_TARGET } from '../../../shared/game';
import { RangeControl } from '../../ui/RangeControl';
import { useHostControls } from '../hostControls';
import type { HostActions } from '../useHostActions';

const TARGET_TICK_STEP = 5;

/** For the Lobby only: the server refuses a new Target in a running game. */
export const TargetSlider = ({
  target,
  changeTarget,
}: {
  target: number;
  changeTarget: HostActions<'phoneHost'>['changeTarget'];
}): ReactNode => {
  const { t } = useHostControls();

  return (
    <RangeControl
      id="target"
      label={t.targetLabel}
      min={MIN_TARGET}
      max={MAX_TARGET}
      unit={` ${t.cardsUnit(target)}`}
      tickStep={TARGET_TICK_STEP}
      saved={target}
      onChange={(value) => void changeTarget({ target: value })}
    />
  );
};
