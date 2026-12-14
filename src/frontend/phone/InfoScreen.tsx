import type { ComponentProps, ReactNode } from 'react';

import styles from './InfoScreen.module.css';

/**
 * A screen the player only watches (canvas `Phone-Mini`, layout `info`): a picture on top (an avatar or an icon), the
 * headline, a sub line and extras under it (a chip, a clock ring). Everything centred in the task area.
 * @param props - The picture, the headline, the sub line, the extras and native div props (`data-testid`, `role`).
 * @returns the screen.
 */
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
