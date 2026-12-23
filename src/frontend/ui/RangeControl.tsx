import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';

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

const useSlider = (saved: number, onChange: (value: number) => void) => {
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
    onPointerUp: flush,
    onKeyUp: flush,
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      const next = Number(event.target.value);
      setValue(next);
      pending.current = next;
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, SLIDER_DEBOUNCE_MS);
    },
  };
};

/** Shows a new value at once, and calls `onChange` 300 ms after the last move or on release. */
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
  const inputProps = useSlider(saved, onChange);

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
      {...inputProps}
    />
  );
};
