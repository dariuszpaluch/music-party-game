import { useEffect, useState, type ChangeEvent, type ReactNode } from 'react';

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

/** Shows a new value at once, and calls `onChange` 300 ms after the last move, on release, or when it goes away. */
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
  const { sendLater, sendNow } = useDebounce(onChange, SLIDER_DEBOUNCE_MS);
  useEffect(() => setValue(saved), [saved]);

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
      onPointerUp={sendNow}
      onKeyUp={sendNow}
    />
  );
};
