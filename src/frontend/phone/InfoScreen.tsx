import type { ComponentProps, ReactNode } from 'react';

import styles from './InfoScreen.module.css';

export const InfoScreen = ({
  art,
  title,
  sub,
  children,
  className,
  ...native
}: Omit<ComponentProps<'div'>, 'title'> & {
  art?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
}): ReactNode => (
  <div {...native} className={[styles.info, className].filter(Boolean).join(' ')}>
    {art}
    <h1 className={styles.title}>{title}</h1>
    {sub && <p className={styles.sub}>{sub}</p>}
    {children}
  </div>
);
