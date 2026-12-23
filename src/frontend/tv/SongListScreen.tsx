import { useEffect, useRef, useState, type ReactNode } from 'react';

import { SONG_TABS, SONGS_PAGE_SIZE, type SongCollectionFilter, type SongRow, type SongTab } from '../../shared/songs';
import { Button } from '../ui/Button';
import { Checkbox } from '../ui/Checkbox';
import { InfoHint } from '../ui/InfoHint';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { Segmented } from '../ui/Segmented';
import { Select } from '../ui/Select';
import { Spinner } from '../ui/Spinner';
import { SongEditDialog } from './SongEditDialog';
import { SongListRow, songRowInputId, type CheckState } from './SongListRow';
import listStyles from './SongListRow.module.css';
import styles from './SongListScreen.module.css';
import { useTvText } from './tvLang';
import { useSongs } from './useSongs';
import { useYears } from './useYears';
import { YearCheckProgress } from './YearCheckProgress';

const SEARCH_DEBOUNCE_MS = 250;
const LOAD_MORE_MARGIN = '200px';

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
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [collection, setCollection] = useState<SongCollectionFilter>(initialCollection);
  const [tab, setTab] = useState<SongTab>(initialTab);
  const [limit, setLimit] = useState(SONGS_PAGE_SIZE);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [editing, setEditing] = useState<SongRow | null>(null);
  const listRef = useRef<HTMLElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const allRef = useRef<HTMLInputElement>(null);
  const filterRef = useRef<HTMLSelectElement>(null);
  const chosenRef = useRef<{ spotifyId: string; index: number }>(null);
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
  const selectedIds = items.map(({ spotifyId }) => spotifyId).filter((id) => selected.has(id));
  const isAllSelected = items.length > 0 && selectedIds.length === items.length;

  const filters = [
    { value: 'picked', name: t.songsCollectionPicked(data?.picked.length ?? 0) },
    ...(data?.available ?? []).map(({ code, name }) => ({ value: code, name })),
    { value: 'all', name: t.songsCollectionAll },
  ];
  const filterName = filters.find(({ value }) => value === collection)?.name ?? collection;

  const collectionCounts: Record<string, number | undefined> = {
    picked: data?.picked.length,
    all: data?.available.length,
  };
  const hasCollectionColumn = (collectionCounts[collection] ?? 1) > 1;

  const stoppedText = job?.stopped && !job.running ? t.yearsStopped[job.stopped] : undefined;

  const check = (songs: Parameters<typeof start>[0]): void => void start(songs).then(reload);

  const checkFilter = (): void => {
    filterRef.current?.focus();
    check({ collection });
  };

  const startOver = (): void => {
    setLimit(SONGS_PAGE_SIZE);
    setSelected(new Set());
  };

  useEffect(() => {
    const timeout = setTimeout(() => setQ(search), SEARCH_DEBOUNCE_MS);

    return () => clearTimeout(timeout);
  }, [search]);

  useEffect(() => {
    if (!hasMore || !moreRef.current) {
      return undefined;
    }

    const observer = new IntersectionObserver(([entry]) => entry?.isIntersecting && setLimit(limit + SONGS_PAGE_SIZE), {
      root: listRef.current,
      rootMargin: LOAD_MORE_MARGIN,
    });
    observer.observe(moreRef.current);

    return () => observer.disconnect();
  }, [hasMore, limit]);

  useEffect(() => {
    if (allRef.current) {
      allRef.current.indeterminate = selectedIds.length > 0 && !isAllSelected;
    }
  });

  useEffect(() => {
    const chosen = chosenRef.current;
    const rows = data?.items ?? [];
    const row = rows.find(({ spotifyId }) => spotifyId === chosen?.spotifyId);

    if (!chosen || row?.unsure) {
      return;
    }

    chosenRef.current = null;

    if (document.activeElement !== document.body) {
      return;
    }

    const next = row ?? rows[chosen.index] ?? rows.at(-1);
    const target = next ? document.getElementById(songRowInputId(next.spotifyId)) : filterRef.current;
    target?.focus();
  }, [data]);

  const toggleSelected = ({ spotifyId }: SongRow): void => {
    const next = new Set(selected);

    if (!next.delete(spotifyId)) {
      next.add(spotifyId);
    }

    setSelected(next);
  };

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
      <div className={styles.filters}>
        <Input
          className={styles.search}
          type="search"
          icon="search"
          aria-label={t.songsSearchLabel}
          placeholder={t.songsSearchPlaceholder}
          value={search}
          data-testid="songs-search"
          onChange={(event) => {
            setSearch(event.target.value);
            startOver();
          }}
        />
        <label htmlFor="collection-filter" className={styles.collectionLabel}>
          {t.songsCollectionLabel}
        </label>
        <Select
          ref={filterRef}
          id="collection-filter"
          value={collection}
          data-testid="songs-collection"
          onChange={(event) => {
            setCollection(event.target.value as SongCollectionFilter);
            startOver();
          }}
        >
          {filters.map(({ value, name }) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </Select>
        <InfoHint label={t.yearsHintLabel}>{t.yearsHint}</InfoHint>
        {data && data.toCheck > 0 && loadedCollection === collection && (
          <Button
            icon="search"
            aria-label={t.songsCheckCollectionAria(data.toCheck, filterName)}
            data-testid="songs-check-collection"
            onClick={checkFilter}
          >
            {t.songsCheckCollection(data.toCheck)}
          </Button>
        )}
        <Segmented
          aria-label={t.songsShow}
          tone="accent"
          size="lg"
          options={SONG_TABS.map((value) => ({
            value,
            label: t.songsTabs[value],
            badge: value === 'unsure' ? data?.unsure : undefined,
          }))}
          value={tab}
          onChange={(next) => {
            setTab(next);
            startOver();
          }}
        />
      </div>

      {selectedIds.length > 0 && (
        <div className={styles.selection} role="toolbar" aria-label={t.songsSelection} data-testid="songs-selection">
          <b className={styles.selected} data-testid="songs-selected">
            {t.songsSelected(selectedIds.length)}
          </b>
          <span className={styles.spacer} />
          <Button
            size="sm"
            icon="ban"
            data-testid="songs-switch-off"
            onClick={() => void switchSongs(selectedIds, false)}
          >
            {t.songsSwitchOff}
          </Button>
          <Button
            size="sm"
            icon="check"
            data-testid="songs-switch-on"
            onClick={() => void switchSongs(selectedIds, true)}
          >
            {t.songsSwitchOn}
          </Button>
          <Button
            size="sm"
            icon="search"
            data-testid="songs-check-years"
            onClick={() => check({ spotifyIds: selectedIds })}
          >
            {t.songsCheckYears}
          </Button>
          <Button size="sm" variant="ghost" data-testid="songs-unselect" onClick={() => setSelected(new Set())}>
            {t.songsUnselect}
          </Button>
        </div>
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
        <div className={`${styles.head} ${hasCollectionColumn ? listStyles.colsWithCollection : listStyles.cols}`}>
          <Checkbox
            ref={allRef}
            checked={isAllSelected}
            disabled={!items.length}
            aria-label={t.songsSelectAll}
            data-testid="songs-select-all"
            onChange={() => setSelected(new Set(isAllSelected ? [] : items.map(({ spotifyId }) => spotifyId)))}
          />
          <span aria-hidden="true">{t.songsColumns.on}</span>
          <span aria-hidden="true">{t.songsColumns.title}</span>
          <span aria-hidden="true">{t.songsColumns.artist}</span>
          <span aria-hidden="true">{t.songsColumns.year}</span>
          <span aria-hidden="true">{t.songsColumns.source}</span>
          {hasCollectionColumn && <span aria-hidden="true">{t.songsColumns.collection}</span>}
          <span aria-hidden="true" className={styles.lastHead}>
            {t.songsColumns.preview}
          </span>
        </div>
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
            isSelected={selected.has(song.spotifyId)}
            canPreview={canPreview}
            canConfirmYear={canConfirmYear}
            onSelect={toggleSelected}
            onToggle={(row) => void toggle(row)}
            onPreview={(row) => void preview(row)}
            onCheck={(row) => check({ spotifyIds: [row.spotifyId] })}
            onEdit={setEditing}
            onConfirmYear={(row, year) => {
              chosenRef.current = { spotifyId: row.spotifyId, index };
              void confirmYear(row, year);
            }}
          />
        ))}
        {data && !items.length && <p className={styles.empty}>{t.songsEmpty}</p>}
        {hasMore && (
          <div ref={moreRef} className={styles.more} data-testid="songs-more">
            <Spinner />
            {t.songsLoadingMore}
          </div>
        )}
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
