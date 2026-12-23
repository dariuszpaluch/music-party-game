import { useId, type ComponentProps, type CSSProperties, type ReactNode } from 'react';

import styles from './Forms.module.css';

export type SliderProps = Omit<ComponentProps<'input'>, 'type' | 'value' | 'min' | 'max'> & {
  label: ReactNode;
  value: number;
  min: number;
  max: number;
  unit?: string;
  tickStep?: number;
  valueTestId?: string;
};

const ticksOf = (min: number, max: number, tickStep: number): number[] =>
  Array.from({ length: Math.floor((max - min) / tickStep) + 1 }, (_, index) => min + index * tickStep);

/** Without `tickStep` the slider has no marks. The first mark is at `min`. */
export const Slider = ({
  label,
  value,
  min,
  max,
  unit = '',
  tickStep,
  valueTestId,
  id,
  className,
  ...rest
}: SliderProps): ReactNode => {
  const fallbackId = useId();
  const inputId = id ?? fallbackId;

  return (
    <div className={[styles.slider, className].filter(Boolean).join(' ')}>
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
      {tickStep && (
        <div className={styles.ticks} aria-hidden="true">
          {ticksOf(min, max, tickStep).map((tick) => (
            <span key={tick} style={{ '--share': (tick - min) / (max - min) } as CSSProperties}>
              {tick}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};
