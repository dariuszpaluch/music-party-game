import { useEffect, useState, type ReactNode } from 'react';

import { SONG_TABS, SONGS_PAGE_SIZE, type SongCollectionFilter, type SongRow, type SongTab } from '../../shared/songs';
import { DICTIONARY } from '../shared/i18n';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Segmented } from '../ui/Segmented';
import { Select } from '../ui/Select';
import { Modal } from './Modal';
import { SongEditDialog } from './SongEditDialog';
import { SongListRow, type CheckState } from './SongListRow';
import listStyles from './SongListRow.module.css';
import styles from './SongListScreen.module.css';
import { useSongs } from './useSongs';
import { useYears } from './useYears';
import { YearsBand } from './YearsBand';

const t = DICTIONARY.pl;
const SEARCH_DEBOUNCE_MS = 250;

type SongListScreenProps = {
  canPreview: boolean;
  onClose: () => void;
  initialTab?: SongTab;
};

export const SongListScreen = ({ canPreview, onClose, initialTab = 'all' }: SongListScreenProps): ReactNode => {
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [collection, setCollection] = useState<SongCollectionFilter>('picked');
  const [tab, setTab] = useState<SongTab>(initialTab);
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<SongRow | null>(null);
  const { status, failed, start, stop } = useYears();
  const job = status?.job;
  const refreshKey = job ? `${job.running}|${job.current?.spotifyId}|${job.done}|${job.unsure}` : undefined;
  const { data, loadFailed, problem, toggle, preview, stopPreview, save } = useSongs({
    q,
    collection,
    tab,
    page,
    refreshKey,
  });

  useEffect(() => {
    const timeout = setTimeout(() => {
      setQ(search);
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);

    return () => clearTimeout(timeout);
  }, [search]);

  const first = data ? (page - 1) * SONGS_PAGE_SIZE + 1 : 0;
  const last = data ? first + data.items.length - 1 : 0;
  const lastPage = data ? Math.max(1, Math.ceil(data.total / SONGS_PAGE_SIZE)) : 1;

  const checkOf = (spotifyId: string): CheckState => {
    if (job?.current?.spotifyId === spotifyId) {
      return 'checking';
    }

    return job?.queued.includes(spotifyId) ? 'queued' : 'idle';
  };

  return (
    <Modal title={t.songsTitle} onClose={onClose} testId="songs" className={styles.dialog}>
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
          onChange={(event) => setSearch(event.target.value)}
        />
        <label htmlFor="collection-filter" className={styles.collectionLabel}>
          {t.songsCollectionLabel}
        </label>
        <Select
          id="collection-filter"
          value={collection}
          data-testid="songs-collection"
          onChange={(event) => {
            setCollection(event.target.value as SongCollectionFilter);
            setPage(1);
          }}
        >
          <option value="picked">{t.songsCollectionPicked(data?.picked.length ?? 0)}</option>
          {(data?.available ?? []).map(({ code, name }) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
          <option value="all">{t.songsCollectionAll}</option>
        </Select>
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
            setPage(1);
          }}
        />
        {data && (
          <span className={styles.count} data-testid="songs-count">
            {t.songsCount(data.scope, data.switchedOff)}
          </span>
        )}
      </div>

      {job && <YearsBand job={job} onCheckAll={() => void start()} onStop={() => void stop()} />}
      {failed && (
        <p className={styles.problem} role="alert" data-testid="years-problem">
          {t.yearsFailed}
        </p>
      )}

      <section aria-label={t.songsTitle} className={styles.list}>
        <div className={`${styles.head} ${listStyles.cols}`} aria-hidden="true">
          <span>{t.songsColumns.on}</span>
          <span>{t.songsColumns.year}</span>
          <span>{t.songsColumns.title}</span>
          <span>{t.songsColumns.artist}</span>
          <span>{t.songsColumns.collection}</span>
          <span>{t.songsColumns.source}</span>
          <span className={styles.lastHead}>{t.songsColumns.preview}</span>
        </div>
        {data?.items.map((song) => (
          <SongListRow
            key={song.spotifyId}
            song={song}
            collectionName={
              data.available.find(({ code }) => code === song.collections[0])?.name ?? song.collections[0]
            }
            check={checkOf(song.spotifyId)}
            canPreview={canPreview}
            onToggle={(row) => void toggle(row)}
            onPreview={(row) => void preview(row)}
            onCheck={(row) => void start([row.spotifyId])}
            onEdit={setEditing}
          />
        ))}
        {data && !data.items.length && <p className={styles.empty}>{t.songsEmpty}</p>}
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
          {data && data.total > 0 && t.songsRange(first, last, data.total)}
        </span>
        <div className={styles.pager}>
          <Button disabled={page <= 1} data-testid="songs-prev" onClick={() => setPage(page - 1)}>
            {t.songsPrev}
          </Button>
          <Button disabled={page >= lastPage} data-testid="songs-next" onClick={() => setPage(page + 1)}>
            {t.songsNext}
          </Button>
          <Button variant="primary" icon="chevron-left" data-testid="songs-close" onClick={onClose}>
            {t.songsBack}
          </Button>
        </div>
      </footer>
      {editing && (
        <SongEditDialog
          song={data?.items.find((row) => row.spotifyId === editing.spotifyId) ?? editing}
          canPreview={canPreview}
          onSave={save}
          onPreview={preview}
          onStopPreview={stopPreview}
          onClose={() => setEditing(null)}
        />
      )}
    </Modal>
  );
};
