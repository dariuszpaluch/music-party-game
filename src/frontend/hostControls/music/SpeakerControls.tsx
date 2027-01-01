import type { ReactNode } from 'react';

import { VOLUME_MAX, type MusicStatus, type SpeakerDevice } from '../../../shared/music';
import type { Dictionary } from '../../shared/i18n';
import { RangeControl } from '../../ui/RangeControl';
import { Select } from '../../ui/Select';
import { useHostControls } from '../hostControls';
import { isVolumeLocked } from './isVolumeLocked';
import styles from './SpeakerControls.module.css';
import type { useMusic } from './useMusic';

const deviceNote = (t: Dictionary, device: SpeakerDevice): string => {
  if (device.restricted) {
    return ` (${t.speakerLocked})`;
  }

  return device.supportsVolume ? '' : ` (${t.speakerNoVolume})`;
};

export const SpeakerControls = ({
  status,
  pickSpeaker,
  setRevealVolume,
  setQuietVolume,
  parts = 'all',
}: { status: MusicStatus; parts?: 'all' | 'picker' | 'volumes' } & Pick<
  ReturnType<typeof useMusic>,
  'pickSpeaker' | 'setRevealVolume' | 'setQuietVolume'
>): ReactNode => {
  const { t } = useHostControls();
  const choice = status.speaker;
  const listed = status.devices.some((device) => device.id === choice?.id);
  const noVolume = isVolumeLocked(status);

  return (
    <>
      {parts !== 'volumes' && (
        <Select
          id="speaker"
          className={styles.fill}
          {...(parts === 'picker' ? { 'aria-label': t.speakerLabel } : { label: t.speakerLabel })}
          data-testid="speaker"
          value={choice?.id ?? ''}
          onChange={(event) => void pickSpeaker(event.target.value)}
        >
          <option value="" disabled>
            {t.speakerPick}
          </option>
          {choice && !listed && <option value={choice.id}>{choice.name}</option>}
          {status.devices.map((device) => (
            <option key={device.id} value={device.id}>
              {device.name}
              {deviceNote(t, device)}
            </option>
          ))}
        </Select>
      )}
      {parts !== 'picker' && (
        <>
          <RangeControl
            id="reveal-volume"
            label={t.revealVolumeLabel}
            min={0}
            max={VOLUME_MAX}
            unit="%"
            saved={status.revealVolume}
            disabled={noVolume}
            onChange={(percent) => void setRevealVolume(percent)}
          />
          <RangeControl
            id="quiet-volume"
            label={t.quietVolumeLabel}
            min={0}
            max={VOLUME_MAX}
            unit="%"
            saved={status.quietVolume}
            disabled={noVolume}
            onChange={(percent) => void setQuietVolume(percent)}
          />
        </>
      )}
    </>
  );
};
