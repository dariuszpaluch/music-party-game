import type { ReactNode } from 'react';

import styles from './SlideDigits.module.css';

/**
 * A number whose digits slide in from above when they change (the countdown clocks of the TV). A digit that stays the
 * same does not move: its key keeps it in place. With reduced motion the digits just change.
 * @param props - The number to show.
 * @returns the digits.
 */
export const SlideDigits = ({ value }: { value: number }): ReactNode => (
  <span className={styles.digits}>
    {[...String(value)].map((digit, i, all) => (
      // A new digit mounts again (the key has the digit), so its slide-in plays; the place counts from the right
      <span key={`${all.length - i}-${digit}`} className={styles.digit}>
        {digit}
      </span>
    ))}
  </span>
);
