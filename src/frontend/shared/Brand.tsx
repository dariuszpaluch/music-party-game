import type { ReactNode } from 'react';

import styles from './Brand.module.css';
import { Icon } from './Icon';

/**
 * The logo: a yellow disc and the name.
 * @param props - `tv` for the bigger host version.
 * @returns the logo.
 */
export const Brand = ({ tv = false }: { tv?: boolean }): ReactNode => (
  <div className={tv ? `${styles.brand} ${styles.tv}` : styles.brand}>
    <span className={styles.disc}>
      <Icon name="disc" size={tv ? 32 : 26} />
    </span>
    Music Party
  </div>
);
