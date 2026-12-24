import type { ReactNode } from 'react';

import { SONG_START_MAX_S, SONG_START_STEP_S, type GameSettings } from '../../../shared/game';
import { RangeControl } from '../../ui/RangeControl';
import { useHostControls } from '../hostControls';
import type { HostActions } from '../useHostActions';

export const SongStartField = ({
  settings,
  changeSettings,
}: {
  settings: GameSettings;
  changeSettings: HostActions<'phoneHost'>['changeSettings'];
}): ReactNode => {
  const { t } = useHostControls();

  return (
    <RangeControl
      id="song-start"
      label={t.songStartLabel}
      min={0}
      max={SONG_START_MAX_S}
      step={SONG_START_STEP_S}
      unit={` ${t.timesUnit}`}
      saved={settings.songStart}
      onChange={(songStart) => void changeSettings({ songStart })}
    />
  );
};
