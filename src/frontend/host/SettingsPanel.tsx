import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';

import { VOLUME_MAX, type MusicStatus, type SpeakerDevice } from '../../shared/music';
import { DICTIONARY } from '../shared/i18n';
import { Select } from '../ui/Select';
import { Slider } from '../ui/Slider';
import styles from './SettingsPanel.module.css';
import type { useMusic } from './useMusic';

const t = DICTIONARY.pl;
/** The slider sends its value this long after the last move, not on every pixel. */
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

/** Shows the value at once, tells the server after a short pause or on release. Follows a saved value changed by another slider of the same setting. */
export const useSlider = (saved: number, onChange: (value: number) => void) => {
  const [value, setValue] = useState(saved);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pending = useRef<number>(undefined);
  useEffect(() => setValue(saved), [saved]);
  useEffect(() => () => clearTimeout(timer.current), []);

  /** Sends the last moved value now. Called on release, so a reload right after the move loses nothing. */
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

const deviceNote = (device: SpeakerDevice): string => {
  if (device.restricted) {
    return ` (${t.speakerLocked})`;
  }

  return device.supportsVolume ? '' : ` (${t.speakerNoVolume})`;
};

export const SpeakerControls = ({
  status,
  pickSpeaker,
  setVolume,
  setGuessVolume,
  parts = 'all',
}: { status: MusicStatus; parts?: 'all' | 'picker' | 'volumes' } & Pick<
  ReturnType<typeof useMusic>,
  'pickSpeaker' | 'setVolume' | 'setGuessVolume'
>): ReactNode => {
  // A picked speaker that Spotify no longer lists stays visible, so the host sees what is wrong
  const choice = status.speaker;
  const listed = status.devices.some((device) => device.id === choice?.id);
  const noVolume = status.devices.some((device) => device.id === choice?.id && !device.supportsVolume);

  return (
    <>
      {parts !== 'volumes' && (
        <Select
          id="speaker"
          className={styles.fill}
          // In the lobby panel the first option says what the list is, so the label is for screen readers only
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
              {deviceNote(device)}
            </option>
          ))}
        </Select>
      )}
      {parts !== 'picker' && (
        <>
          <RangeControl
            id="volume"
            label={t.volumeLabel}
            min={0}
            max={VOLUME_MAX}
            unit="%"
            saved={status.volume}
            disabled={noVolume}
            onChange={(percent) => void setVolume(percent)}
          />
          <RangeControl
            id="guess-volume"
            label={t.guessVolumeLabel}
            min={0}
            max={VOLUME_MAX}
            unit="%"
            saved={status.guessVolume}
            disabled={noVolume}
            onChange={(percent) => void setGuessVolume(percent)}
          />
        </>
      )}
    </>
  );
};
