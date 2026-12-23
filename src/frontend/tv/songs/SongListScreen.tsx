import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import { SONGS_PAGE_SIZE, type SongCollectionFilter, type SongRow, type SongTab } from '../../../shared/songs';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import { useTvText } from '../tvLang';
import { useYears } from '../useYears';
import { LoadMore } from './LoadMore';
import { SelectedSongsBar } from './SelectedSongsBar';
import { SongEditDialog } from './SongEditDialog';
import { SongFilters, type SongFilter } from './SongFilters';
import { SongListHead } from './SongListHead';
import { SongListRow } from './SongListRow';
import styles from './SongListScreen.module.css';
import type { CheckState } from './SongYearCheck';
import { useFocusAfterYearChoice } from './useFocusAfterYearChoice';
import { useSelectedSongs } from './useSelectedSongs';
import { useSongs } from './useSongs';
import { YearCheckProgress } from './YearCheckProgress';

const SEARCH_DEBOUNCE_MS = 250;

type SongListScreenProps = {
  canPreview: boolean;
  onClose: () => void;
  initialTab?: SongTab;
  initialCollection?: SongCollectionFilter;
};

export const SongListScreen = ({
  canPreview,
  onClose,
  initialTab = 'all',
  initialCollection = 'picked',
}: SongListScreenProps): ReactNode => {
  const t = useTvText();
  const [filter, setFilter] = useState<SongFilter>({ search: '', collection: initialCollection, tab: initialTab });
  const { search, collection, tab } = filter;
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(SONGS_PAGE_SIZE);
  const [editing, setEditing] = useState<SongRow | null>(null);
  const listRef = useRef<HTMLElement>(null);
  const collectionRef = useRef<HTMLSelectElement>(null);
  const { status, failed, start, stop } = useYears();
  const job = status?.job;
  const refreshKey = job
    ? `${job.running}|${job.current?.spotifyId}|${job.done}|${job.unsure}|${job.queued.length}`
    : undefined;
  const {
    data,
    loadedCollection,
    loadFailed,
    problem,
    reload,
    toggle,
    switchSongs,
    preview,
    stopPreview,
    save,
    confirmYear,
    canConfirmYear,
  } = useSongs({ q, collection, tab, limit, edited: editing?.spotifyId, refreshKey });
  const items = data?.items ?? [];
  const loadedSongs = data?.edited ? [...items, data.edited] : items;
  const hasMore = data !== undefined && items.length === limit && data.total > limit;
  const { selectedIds, selectedPart, isSelected, toggle: toggleSelected, toggleAll, clear } = useSelectedSongs(items);
  const rememberYearChoice = useFocusAfterYearChoice(data?.items, collectionRef);
  const loadMore = useCallback(() => setLimit(limit + SONGS_PAGE_SIZE), [limit]);

  const collectionCounts: Record<string, number | undefined> = {
    picked: data?.picked.length,
    all: data?.available.length,
  };
  const hasCollectionColumn = (collectionCounts[collection] ?? 1) > 1;

  const stoppedText = job?.stopped && !job.running ? t.yearsStopped[job.stopped] : undefined;

  const check = (songs: Parameters<typeof start>[0]): void => void start(songs).then(reload);

  const checkCollection = (): void => {
    collectionRef.current?.focus();
    check({ collection });
  };

  const changeFilter = (next: SongFilter): void => {
    setFilter(next);
    setLimit(SONGS_PAGE_SIZE);
    clear();
  };

  useEffect(() => {
    const timeout = setTimeout(() => setQ(search), SEARCH_DEBOUNCE_MS);

    return () => clearTimeout(timeout);
  }, [search]);

  const checkOf = (spotifyId: string): CheckState => {
    if (job?.current?.spotifyId === spotifyId) {
      return 'checking';
    }

    return job?.queued.includes(spotifyId) ? 'queued' : 'idle';
  };

  return (
    <Modal
      title={t.songsTitle}
      onClose={onClose}
      testId="songs"
      className={styles.dialog}
      titleExtra={
        <>
          {data && (
            <span className={styles.count} data-testid="songs-count">
              {t.songsCount(data.scope, data.switchedOff)}
            </span>
          )}
          <span className={styles.spacer} />
          {job?.running && <YearCheckProgress job={job} onStop={() => void stop()} />}
        </>
      }
    >
      <p className={styles.lead}>{t.songsLead}</p>
      <SongFilters
        ref={collectionRef}
        filter={filter}
        page={data}
        onChange={changeFilter}
        onCheck={loadedCollection === collection ? checkCollection : undefined}
      />

      {selectedIds.length > 0 && (
        <SelectedSongsBar
          count={selectedIds.length}
          onSwitchOff={() => void switchSongs(selectedIds, false)}
          onSwitchOn={() => void switchSongs(selectedIds, true)}
          onCheck={() => check({ spotifyIds: selectedIds })}
          onUnselect={clear}
        />
      )}
      {stoppedText && (
        <p className={styles.problem} role="alert" data-testid="years-stopped">
          {stoppedText}
        </p>
      )}
      {failed && (
        <p className={styles.problem} role="alert" data-testid="years-problem">
          {t.yearsFailed}
        </p>
      )}

      <section ref={listRef} aria-label={t.songsTitle} className={styles.list}>
        <SongListHead
          selectedPart={selectedPart}
          isEmpty={!items.length}
          hasCollectionColumn={hasCollectionColumn}
          onToggleAll={toggleAll}
        />
        {items.map((song, index) => (
          <SongListRow
            key={song.spotifyId}
            song={song}
            collectionName={
              hasCollectionColumn
                ? (data?.available.find(({ code }) => code === song.collections[0])?.name ?? song.collections[0])
                : undefined
            }
            check={checkOf(song.spotifyId)}
            isSelected={isSelected(song.spotifyId)}
            canPreview={canPreview}
            canConfirmYear={canConfirmYear}
            onSelect={toggleSelected}
            onToggle={(row) => void toggle(row)}
            onPreview={(row) => void preview(row)}
            onCheck={(row) => check({ spotifyIds: [row.spotifyId] })}
            onEdit={setEditing}
            onConfirmYear={(row, year) => {
              rememberYearChoice(row, index);
              void confirmYear(row, year);
            }}
          />
        ))}
        {data && !items.length && <p className={styles.empty}>{t.songsEmpty}</p>}
        {hasMore && <LoadMore listRef={listRef} onMore={loadMore} />}
      </section>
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
          {data && data.total > 0 && t.songsRange(1, items.length, data.total)}
        </span>
        <Button variant="primary" icon="chevron-left" data-testid="songs-close" onClick={onClose}>
          {t.songsBack}
        </Button>
      </footer>
      {editing && (
        <SongEditDialog
          song={loadedSongs.find((row) => row.spotifyId === editing.spotifyId) ?? editing}
          canPreview={canPreview}
          check={checkOf(editing.spotifyId)}
          checkProblem={failed ? t.yearsFailed : stoppedText}
          onCheck={({ spotifyId }) => check({ spotifyIds: [spotifyId] })}
          onSave={save}
          onPreview={preview}
          onStopPreview={stopPreview}
          onClose={() => setEditing(null)}
        />
      )}
    </Modal>
  );
};
