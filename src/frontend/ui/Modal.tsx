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

/** Mount it to open it, unmount it to close it. */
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
