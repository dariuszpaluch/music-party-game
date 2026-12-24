import { useEffect, useRef, type ReactNode } from 'react';

import { AVATARS, type AvatarId } from '../../../shared/avatars';
import type { Dictionary } from '../../shared/i18n';
import { PlayerAvatar } from '../../shared/PlayerAvatar';
import styles from './AvatarGrid.module.css';
import { scrollDistance } from './scrollDistance';

const RING_PX = 8;
const FADE_PX = 44;

type AvatarGridProps = {
  t: Dictionary;
  labelledBy: string;
  /** Stands first in the grid. Without it the avatars have their usual order. */
  first: AvatarId | undefined;
  chosen: AvatarId | undefined;
  taken: readonly AvatarId[];
  onChoose: (avatar: AvatarId) => void;
};

/** Scrolls its own box to the chosen avatar when it changes. It does not scroll the page. */
export const AvatarGrid = ({ t, labelledBy, first, chosen, taken, onChoose }: AvatarGridProps): ReactNode => {
  const gridRef = useRef<HTMLDivElement>(null);
  const scrollbarRef = useRef<HTMLSpanElement>(null);
  const thumbRef = useRef<HTMLSpanElement>(null);
  const order = first ? [first, ...AVATARS.filter((id) => id !== first)] : AVATARS;

  const moveThumb = (): void => {
    if (!gridRef.current || !scrollbarRef.current || !thumbRef.current) {
      return;
    }

    const { scrollTop, clientHeight, scrollHeight } = gridRef.current;
    scrollbarRef.current.hidden = scrollHeight <= clientHeight;
    thumbRef.current.style.top = `${(100 * scrollTop) / scrollHeight}%`;
    thumbRef.current.style.height = `${(100 * clientHeight) / scrollHeight}%`;
  };

  useEffect(() => {
    if (!gridRef.current) {
      return undefined;
    }

    const observer = new ResizeObserver(moveThumb);
    observer.observe(gridRef.current);

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const grid = gridRef.current;
    const option = grid?.querySelector('[aria-pressed="true"]');

    if (!grid || !option) {
      return;
    }

    const { top, bottom } = grid.getBoundingClientRect();
    grid.scrollBy(0, scrollDistance(option, { top: top + RING_PX, bottom: bottom - FADE_PX }));
  }, [chosen]);

  return (
    <div className={styles.frame}>
      <div
        ref={gridRef}
        className={styles.grid}
        role="group"
        aria-labelledby={labelledBy}
        data-testid="avatar-grid"
        onScroll={moveThumb}
      >
        {order.map((id) => {
          const isTaken = taken.includes(id);

          return (
            <button
              key={id}
              type="button"
              className={styles.avatar}
              aria-pressed={id === chosen}
              aria-label={`${t.avatarName} ${AVATARS.indexOf(id) + 1}${isTaken ? `, ${t.avatarTakenLabel}` : ''}`}
              disabled={isTaken}
              data-testid="avatar-option"
              data-avatar={id}
              onClick={() => onChoose(id)}
            >
              <PlayerAvatar avatar={id} className={styles.avatarImage} />
            </button>
          );
        })}
      </div>
      <span ref={scrollbarRef} className={styles.scrollbar} aria-hidden="true">
        <span ref={thumbRef} className={styles.thumb} data-testid="avatar-scroll-thumb" />
      </span>
    </div>
  );
};
