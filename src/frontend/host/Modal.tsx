import { useEffect, useId, useRef, type ReactNode } from 'react';

import styles from './Modal.module.css';

type ModalProps = {
  title: string;
  onClose: () => void;
  testId: string;
  small?: boolean;
  className?: string;
  titleExtra?: ReactNode;
  children: ReactNode;
};

/** A native `<dialog>` opened with `showModal`, so focus stays inside and Esc closes it. Mount it to open it, unmount it to close it. */
export const Modal = ({
  title,
  onClose,
  testId,
  small = false,
  className,
  titleExtra,
  children,
}: ModalProps): ReactNode => {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    // Strict mode runs effects twice: opening an open dialog throws
    if (ref.current && !ref.current.open) {
      ref.current.showModal();
    }
  }, []);

  return (
    <dialog
      ref={ref}
      className={[styles.dialog, small && styles.small, className].filter(Boolean).join(' ')}
      aria-labelledby={titleId}
      data-testid={testId}
      data-led="off"
      // React passes the `close` of a nested dialog up to this one: Esc in an inner window must close only that window
      onClose={(event) => event.target === event.currentTarget && onClose()}
    >
      <div className={styles.head}>
        <h2 id={titleId} className={styles.title}>
          {title}
        </h2>
        {titleExtra}
      </div>
      {children}
    </dialog>
  );
};
