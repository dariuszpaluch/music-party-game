import { useEffect, useRef, useState, type ReactNode } from 'react';

import { useHostControls } from '../../hostControls/hostControls';
import { Button } from '../../ui/Button';
import styles from './WindowAboveSheet.module.css';

/**
 * A window that opens by itself on the phone of the Phone host. Mount it to open it, after the dialogs it must cover:
 * the last opened dialog is on top. It takes the focus without a button under it, so a key meant for a field below
 * presses nothing, and gives the focus back when it goes away.
 */
export const WindowAboveSheet = ({
  label,
  onClose,
  children,
}: {
  /** The name of the window for a screen reader. */
  label: string;
  /** The host closed the window with the button, Esc or the back gesture. */
  onClose: () => void;
  children: ReactNode;
}): ReactNode => {
  const { t } = useHostControls();
  const ref = useRef<HTMLDialogElement>(null);
  const [focusedBefore] = useState(() => document.activeElement);

  useEffect(() => {
    if (ref.current && !ref.current.open) {
      ref.current.showModal();
      ref.current.focus();
    }

    return () => {
      if (focusedBefore instanceof HTMLElement) {
        focusedBefore.focus({ preventScroll: true });
      }
    };
  }, [focusedBefore]);

  return (
    <dialog
      ref={ref}
      className={styles.window}
      tabIndex={-1}
      aria-label={label}
      data-testid="window-above-sheet"
      onClose={onClose}
    >
      <Button
        variant="ghost"
        size="sm"
        icon="x"
        className={styles.close}
        aria-label={t.hostSheetClose}
        data-testid="window-above-sheet-close"
        onClick={() => ref.current?.close()}
      />
      {children}
    </dialog>
  );
};
