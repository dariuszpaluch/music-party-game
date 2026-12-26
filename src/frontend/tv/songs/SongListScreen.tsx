import { useCallback, useRef, useState, type ReactNode } from 'react';

import { SONGS_PAGE_SIZE, type SongCollectionFilter, type SongRow, type SongTab } from '../../../shared/songs';
import { YEAR_PROVIDERS } from '../../../shared/years';
import { useDebounce } from '../../shared/useDebounce';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import { AiLimitQuestion } from '../AiLimitQuestion';
import { useTvText } from '../tvLang';
import { useYears } from '../useYears';
import type { CheckState } from './CheckCell';
import { NO_SELECTED_SONGS } from './selectionOf';
import { SongFilters, type SongFilter } from './SongFilters';
import { SongList } from './SongList';
import { SongListHead } from './SongListHead';
import styles from './SongListScreen.module.css';
import { useSongs } from './useSongs';
import { YearCheckProgress } from './YearCheckProgress';

const SEARCH_DEBOUNCE_MS = 250;

type SongListScreenProps = {
  onClose: () => void;
  initialTab?: SongTab;
  initialCollection?: SongCollectionFilter;
};

export const SongListScreen = ({
  onClose,
  initialTab = 'all',
  initialCollection = 'picked',
}: SongListScreenProps): ReactNode => {
  const t = useTvText();
  const [filter, setFilter] = useState<SongFilter>({ search: '', collection: initialCollection, tab: initialTab });
  const { collection, tab } = filter;
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(SONGS_PAGE_SIZE);
  const [editing, setEditing] = useState<SongRow | null>(null);
  const [selected, setSelected] = useState(NO_SELECTED_SONGS);
  const collectionRef = useRef<HTMLSelectElement>(null);
  const { status, failed, start, stop, askMoreAi } = useYears();
  const job = status?.job;
  const checkingIds = job ? YEAR_PROVIDERS.map((provider) => job.providers[provider].current?.spotifyId) : [];
  const refreshKey = job
    ? `${job.running}|${checkingIds.join()}|${job.done}|${job.unsure}|${job.queued.length}`
    : undefined;
  const {
    data: page,
    loadedCollection,
    loadFailed,
    problem,
    reload,
    ...actions
  } = useSongs({ q, collection, tab, limit, edited: editing?.spotifyId, refreshKey });
  const { sendLater: searchLater } = useDebounce(setQ, SEARCH_DEBOUNCE_MS);
  const loadMore = useCallback(() => setLimit(limit + SONGS_PAGE_SIZE), [limit]);

  const stoppedText = job?.stopped && !job.running ? t.yearsStopped[job.stopped] : undefined;

  const check = (songs: Parameters<typeof start>[0]): void => void start(songs).then(reload);

  const checkCollection = (): void => {
    collectionRef.current?.focus();
    check({ collection });
  };

  const changeFilter = (next: SongFilter): void => {
    setFilter(next);
    setLimit(SONGS_PAGE_SIZE);
    setSelected(NO_SELECTED_SONGS);

    if (next.search !== filter.search) {
      searchLater(next.search);
    }
  };

  const checkOf = (spotifyId: string): CheckState => {
    if (checkingIds.includes(spotifyId)) {
      return 'checking';
    }

    return job?.queued.includes(spotifyId) ? 'queued' : 'idle';
  };

  const reachedAiLimit = job?.reachedAiLimit ?? null;

  const yearCheckProblems = (
    <>
      {reachedAiLimit !== null && (
        <AiLimitQuestion limit={reachedAiLimit} onAskMore={() => void askMoreAi().then(reload)} />
      )}
      {stoppedText && !(reachedAiLimit !== null && job?.stopped === 'ai-limit-reached') && (
        <p className={styles.problem} role="alert" data-testid="years-stopped">
          {stoppedText}
        </p>
      )}
      {failed && (
        <p className={styles.problem} role="alert" data-testid="years-problem">
          {t.yearsFailed}
        </p>
      )}
    </>
  );

  return (
    <Modal
      title={t.songsTitle}
      onClose={onClose}
      testId="songs"
      className={styles.dialog}
      titleExtra={
        <>
          {page && (
            <span className={styles.count} data-testid="songs-count">
              {t.songsCount(page.tabCounts.all, page.tabCounts.off)}
            </span>
          )}
          <span className={styles.spacer} />
          {status?.job.running && <YearCheckProgress status={status} onStop={() => void stop()} />}
        </>
      }
    >
      <p className={styles.lead}>{t.songsLead}</p>
      <SongFilters
        ref={collectionRef}
        filter={filter}
        page={page}
        onChange={changeFilter}
        onCheck={loadedCollection === collection ? checkCollection : undefined}
      />

      {page ? (
        <SongList
          page={page}
          collection={collection}
          limit={limit}
          onMore={loadMore}
          actions={actions}
          yearCheck={{
            stateOf: checkOf,
            start: (spotifyIds) => check({ spotifyIds }),
            problem: failed ? t.yearsFailed : stoppedText,
          }}
          selected={selected}
          onSelectedChange={setSelected}
          editing={editing}
          onEditingChange={setEditing}
          emptyListRef={collectionRef}
        >
          {yearCheckProblems}
        </SongList>
      ) : (
        <>
          {yearCheckProblems}
          <section aria-label={t.songsTitle} className={styles.list}>
            <SongListHead selectedPart="none" hasCollectionColumn={false} />
          </section>
        </>
      )}
      {loadFailed && (
        <p className={styles.problem} role="alert" data-testid="songs-problem">
          {t.songsLoadFailed}
        </p>
      )}
      {problem && (
        <p className={styles.problem} role="alert" data-testid="songs-action-problem">
          {problem}
        </p>
      )}

      <footer className={styles.footer}>
        <span className={styles.note} data-testid="songs-range">
          {page && page.total > 0 && t.songsRange(1, page.items.length, page.total)}
        </span>
        <Button variant="primary" icon="chevron-left" data-testid="songs-close" onClick={onClose}>
          {t.songsBack}
        </Button>
      </footer>
    </Modal>
  );
};
