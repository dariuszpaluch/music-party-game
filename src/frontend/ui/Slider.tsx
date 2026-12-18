import { useId, type ComponentProps, type ReactNode } from 'react';

import styles from './Forms.module.css';

export type SliderProps = Omit<ComponentProps<'input'>, 'type' | 'value' | 'min' | 'max'> & {
  label: ReactNode;
  value: number;
  min: number;
  max: number;
  unit?: string;
  ticks?: boolean;
  /** One row of bar and value; the label is for screen readers only. */
  compact?: boolean;
  valueTestId?: string;
};

const middleOf = (min: number, max: number, step: number): number => min + Math.round((max - min) / 2 / step) * step;

export const Slider = ({
  label,
  value,
  min,
  max,
  unit = '',
  ticks = false,
  compact = false,
  valueTestId,
  id,
  className,
  ...rest
}: SliderProps): ReactNode => {
  const fallbackId = useId();
  const inputId = id ?? fallbackId;

  return (
    <div className={[styles.slider, compact && styles.sliderCompact, className].filter(Boolean).join(' ')}>
      <div className={styles.sliderHead}>
        <label htmlFor={inputId} className={styles.sliderLabel}>
          {label}
        </label>
        <span className={styles.sliderValue} data-testid={valueTestId}>
          {value}
          {unit}
        </span>
      </div>
      <input {...rest} id={inputId} type="range" min={min} max={max} value={value} className={styles.range} />
      {ticks && (
        <div className={styles.ticks} aria-hidden="true">
          <span>{min}</span>
          <span>{middleOf(min, max, Number(rest.step) || 1)}</span>
          <span>{max}</span>
        </div>
      )}
    </div>
  );
};
