import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';

import { useDebounce } from '../shared/useDebounce';
import { Slider } from './Slider';

const SLIDER_DEBOUNCE_MS = 300;

type RangeControlProps = {
  id: string;
  label: string;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  saved: number;
  disabled?: boolean;
  tickStep?: number;
  onChange: (value: number) => void;
};

/**
 * Shows a new value at once, and calls `onChange` 300 ms after the last move, on release, or when it goes away. A new
 * `saved` from another screen does not move a slider that the host holds or has just moved.
 */
export const RangeControl = ({
  id,
  label,
  min,
  max,
  step = 1,
  unit = '',
  saved,
  disabled = false,
  tickStep,
  onChange,
}: RangeControlProps): ReactNode => {
  const [value, setValue] = useState(saved);
  const { sendLater, sendNow, isWaiting } = useDebounce(onChange, SLIDER_DEBOUNCE_MS);
  const isHeld = useRef(false);
  const heldBack = useRef<number>(undefined);

  useEffect(() => {
    if (isHeld.current || isWaiting()) {
      heldBack.current = saved;
    } else {
      setValue(saved);
    }
  }, [saved, isWaiting]);

  useEffect(() => {
    const release = (): void => {
      isHeld.current = false;

      if (isWaiting()) {
        sendNow();
      } else if (heldBack.current !== undefined) {
        setValue(heldBack.current);
      }

      heldBack.current = undefined;
    };

    // On the window: the pointer can leave the slider before the release
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);

    return () => {
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
    };
  }, [sendNow, isWaiting]);

  const moveTo = (event: ChangeEvent<HTMLInputElement>): void => {
    const next = Number(event.target.value);
    heldBack.current = undefined;
    setValue(next);
    sendLater(next);
  };

  return (
    <Slider
      id={id}
      label={label}
      min={min}
      max={max}
      step={step}
      unit={unit}
      tickStep={tickStep}
      disabled={disabled}
      data-testid={id}
      valueTestId={`${id}-value`}
      value={value}
      onChange={moveTo}
      onPointerDown={() => {
        isHeld.current = true;
      }}
      onKeyUp={sendNow}
    />
  );
};
