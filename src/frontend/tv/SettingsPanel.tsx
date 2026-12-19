import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';

import { VOLUME_MAX, type MusicStatus, type SpeakerDevice } from '../../shared/music';
import type { Dictionary } from '../shared/i18n';
import { Select } from '../ui/Select';
import { Slider } from '../ui/Slider';
import styles from './SettingsPanel.module.css';
import { useTvText } from './tvLang';
import type { useMusic } from './useMusic';

const VOLUME_DEBOUNCE_MS = 300;

type RangeControlProps = {
  id: string;
  label: string;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  saved: number;
  disabled?: boolean;
  ticks?: boolean;
  onChange: (value: number) => void;
};

/** Shows the value at once and tells the server after a short pause or on release. */
export const useSlider = (saved: number, onChange: (value: number) => void) => {
  const [value, setValue] = useState(saved);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pending = useRef<number>(undefined);
  useEffect(() => setValue(saved), [saved]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const flush = (): void => {
    clearTimeout(timer.current);

    if (pending.current === undefined) {
      return;
    }

    onChange(pending.current);
    pending.current = undefined;
  };

  return {
    value,
    inputProps: {
      value,
      onPointerUp: flush,
      onKeyUp: flush,
      onChange: (event: ChangeEvent<HTMLInputElement>) => {
        const next = Number(event.target.value);
        setValue(next);
        pending.current = next;
        clearTimeout(timer.current);
        timer.current = setTimeout(flush, VOLUME_DEBOUNCE_MS);
      },
    },
  };
};

export const RangeControl = ({
  id,
  label,
  min,
  max,
  step = 1,
  unit = '',
  saved,
  disabled = false,
  ticks = false,
  onChange,
}: RangeControlProps): ReactNode => {
  const { inputProps } = useSlider(saved, onChange);

  return (
    <Slider
      id={id}
      label={label}
      min={min}
      max={max}
      step={step}
      unit={unit}
      ticks={ticks}
      disabled={disabled}
      data-testid={id}
      valueTestId={`${id}-value`}
      {...inputProps}
    />
  );
};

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
  const t = useTvText();
  const choice = status.speaker;
  const listed = status.devices.some((device) => device.id === choice?.id);
  const noVolume = status.devices.some((device) => device.id === choice?.id && !device.supportsVolume);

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
