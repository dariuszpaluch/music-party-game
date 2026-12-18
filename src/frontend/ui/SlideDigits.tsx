import type { ReactNode } from 'react';

import styles from './SlideDigits.module.css';

/** Only a changed digit slides. With reduced motion the digits just change. */
export const SlideDigits = ({ value }: { value: number }): ReactNode => (
  <span className={styles.digits}>
    {[...String(value)].map((digit, i, all) => (
      <span key={`${all.length - i}-${digit}`} className={styles.digit}>
        {digit}
      </span>
    ))}
  </span>
);
