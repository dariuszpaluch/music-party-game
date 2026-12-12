import type { ReactNode } from 'react';

import { Icon } from '../ui/Icon';
import styles from './Spinner.module.css';

/**
 * A small turning arrow for "checking now" (the year check). Still with reduced motion.
 * @param props - Size in px.
 * @returns the icon.
 */
export const Spinner = ({ size = 16 }: { size?: number }): ReactNode => (
  <span className={styles.spin}>
    <Icon name="refresh-cw" size={size} strokeWidth={2.4} />
  </span>
);
