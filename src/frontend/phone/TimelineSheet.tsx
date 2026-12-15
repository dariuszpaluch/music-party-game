import { useEffect, useRef, type ReactNode } from 'react';

import type { PublicPlayer } from '../../shared/game';
import type { Dictionary } from '../shared/i18n';
import { Button } from '../ui/Button';
import { TimelineCards } from './Timeline';
import styles from './TimelineSheet.module.css';

/**
 * My timeline over the whole screen, read-only. A native `<dialog>`: focus goes in, Esc closes it. Mount it to open it.
 * @param props - Texts, my cards and what to do once it is closed (`byKey`: closed with Esc).
 * @returns the sheet.
 */
export const TimelineSheet = ({
  t,
  me,
  onClose,
}: {
  t: Dictionary;
  me: PublicPlayer;
  onClose: (byKey: boolean) => void;
}): ReactNode => {
  const ref = useRef<HTMLDialogElement>(null);
  // Esc fires `cancel` before `close`
  const byKey = useRef(false);
  useEffect(() => {
    // Strict mode runs effects twice: opening an open dialog throws
    if (ref.current && !ref.current.open) ref.current.showModal();
    // iOS Safari scrolls the page behind a modal dialog: freeze it while the sheet is open
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={styles.sheet}
      aria-labelledby="my-timeline-title"
      data-testid="my-timeline-sheet"
      onCancel={() => {
        byKey.current = true;
      }}
      onClose={() => onClose(byKey.current)}
    >
      <div className={styles.sheetHead}>
        <h2 id="my-timeline-title" className={styles.sheetTitle}>
          {t.myTimeline}
        </h2>
        <Button size="md" icon="x" data-testid="my-timeline-close" onClick={() => ref.current?.close()}>
          {t.myTimelineClose}
        </Button>
      </div>
      <TimelineCards cards={me.timeline} />
    </dialog>
  );
};
