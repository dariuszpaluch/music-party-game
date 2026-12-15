import type { ReactNode } from 'react';

import { Icon } from './Icon';
import styles from './Spinner.module.css';

export const Spinner = ({ size = 16 }: { size?: number }): ReactNode => (
  <span className={styles.spin}>
    <Icon name="refresh-cw" size={size} strokeWidth={2.4} />
  </span>
);
