import { useEffect, useRef, type ReactNode } from 'react';

import type { PublicPlayer } from '../../shared/game';
import type { Dictionary } from '../shared/i18n';
import { Button } from '../ui/Button';
import { TimelineCards } from './TimelineCards';
import styles from './TimelineSheet.module.css';

/** A native `<dialog>`: focus goes in, Esc closes it. Mount it to open it. */
export const TimelineSheet = ({
  t,
  me,
  onClose,
}: {
  t: Dictionary;
  me: PublicPlayer;
  onClose: (closedByKeyboard: boolean) => void;
}): ReactNode => {
  const ref = useRef<HTMLDialogElement>(null);
  const closedByKeyboard = useRef(false);
  useEffect(() => {
    if (ref.current && !ref.current.open) {
      ref.current.showModal();
    }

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
        closedByKeyboard.current = true;
      }}
      onClose={() => onClose(closedByKeyboard.current)}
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
