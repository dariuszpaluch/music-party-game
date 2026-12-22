import { useId, type ReactNode } from 'react';

import { Button } from './Button';
import styles from './InfoHint.module.css';

type InfoHintProps = {
  /** The name of the icon button. */
  label: string;
  children: string;
};

/** An info icon. Its text shows on hover and on focus, so a TV remote and a tap open it too. */
export const InfoHint = ({ label, children }: InfoHintProps): ReactNode => {
  const id = useId();

  return (
    <span className={styles.hint}>
      <Button variant="ghost" size="sm" shape="pill" icon="info" aria-label={label} aria-describedby={id} />
      <span id={id} role="tooltip" className={styles.bubble}>
        {children}
      </span>
    </span>
  );
};
