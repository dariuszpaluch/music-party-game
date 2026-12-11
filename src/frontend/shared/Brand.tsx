import type { ReactNode } from 'react';

import { Icon } from '../ui/Icon';
import styles from './Brand.module.css';

/**
 * The logo: a yellow disc and the name.
 * @param props - `tv` for the bigger host version.
 * @returns the logo.
 */
export const Brand = ({ tv = false }: { tv?: boolean }): ReactNode => (
  <div title="Music Party" className={tv ? `${styles.brand} ${styles.tv}` : styles.brand}>
    <span className={styles.disc}>
      <Icon name="disc" size={tv ? 32 : 26} />
    </span>
    <span className={styles.name}>Music Party</span>
  </div>
);
