import { useEffect, useRef, type ReactNode, type RefObject } from 'react';

import { Spinner } from '../../ui/Spinner';
import { useTvText } from '../tvLang';
import styles from './LoadMore.module.css';

const LOAD_MORE_MARGIN = '200px';

type LoadMoreProps = {
  /** The element that scrolls. */
  listRef: RefObject<HTMLElement | null>;
  /** Called when the end of the list is near. A new function starts the watch again, so keep it stable. */
  onMore: () => void;
};

export const LoadMore = ({ listRef, onMore }: LoadMoreProps): ReactNode => {
  const t = useTvText();
  const moreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!moreRef.current) {
      return undefined;
    }

    const observer = new IntersectionObserver(([entry]) => entry?.isIntersecting && onMore(), {
      root: listRef.current,
      rootMargin: LOAD_MORE_MARGIN,
    });
    observer.observe(moreRef.current);

    return () => observer.disconnect();
  }, [listRef, onMore]);

  return (
    <div ref={moreRef} className={styles.more} data-testid="songs-more">
      <Spinner />
      {t.songsLoadingMore}
    </div>
  );
};
