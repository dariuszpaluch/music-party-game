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
  const isHeld = useRef(false);
  const heldBack = useRef<number>(undefined);

  const send = (next: number): void => {
    heldBack.current = undefined;
    onChange(next);
  };

  const { sendLater, sendNow, isWaiting } = useDebounce(send, SLIDER_DEBOUNCE_MS);

  useEffect(() => {
    if (isHeld.current || isWaiting()) {
      heldBack.current = saved;
    } else {
      setValue(saved);
    }
  }, [saved, isWaiting]);

  useEffect(() => {
    const releaseAlsoOutsideSlider = (): void => {
      isHeld.current = false;
      sendNow();

      if (heldBack.current !== undefined) {
        setValue(heldBack.current);
        heldBack.current = undefined;
      }
    };

    window.addEventListener('pointerup', releaseAlsoOutsideSlider);
    window.addEventListener('pointercancel', releaseAlsoOutsideSlider);

    return () => {
      window.removeEventListener('pointerup', releaseAlsoOutsideSlider);
      window.removeEventListener('pointercancel', releaseAlsoOutsideSlider);
    };
  }, [sendNow]);

  const moveTo = (event: ChangeEvent<HTMLInputElement>): void => {
    const next = Number(event.target.value);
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
