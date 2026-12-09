import { useEffect, useId, useRef, type ReactNode } from 'react';

import styles from './Modal.module.css';

type ModalProps = {
  title: string;
  /** Called when the dialog closes (Esc or the close button of the content). */
  onClose: () => void;
  testId: string;
  /** Small box for a question; the default is wide enough for a list. */
  small?: boolean;
  children: ReactNode;
};

/**
 * A dark dialog on the host screen. It is a native `<dialog>` opened with `showModal`, so focus stays inside and Esc
 * closes it. Mount it to open it, unmount it to close it.
 * @param props - Title, close callback, test id and content.
 * @returns the dialog.
 */
export const Modal = ({ title, onClose, testId, small = false, children }: ModalProps): ReactNode => {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    // Strict mode runs effects twice: opening an open dialog throws
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className={small ? `${styles.dialog} ${styles.small}` : styles.dialog}
      aria-labelledby={titleId}
      data-testid={testId}
      onClose={onClose}
    >
      <h2 id={titleId} className={styles.title}>
        {title}
      </h2>
      {children}
    </dialog>
  );
};
