import { useId, type ComponentProps, type ReactNode } from 'react';

import styles from './Forms.module.css';

export type SliderProps = Omit<ComponentProps<'input'>, 'type' | 'value' | 'min' | 'max'> & {
  label: ReactNode;
  value: number;
  min: number;
  max: number;
  /** Written after the value: "%" or " kart". */
  unit?: string;
  ticks?: boolean;
  /** One row of bar and value, the label only for screen readers (the TV header: it must stay 44 px high). */
  compact?: boolean;
  /** `data-testid` of the value text (e2e reads "70%" from it). */
  valueTestId?: string;
};

/** The middle of a scale, moved to the nearest value the slider can really take (min + n * step). */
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
