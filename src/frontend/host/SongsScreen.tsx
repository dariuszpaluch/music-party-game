import { useEffect, useState, type ReactNode } from 'react';

import { EDITIONS, type EditionCode } from '../../shared/decks';
import { SONG_TABS, SONGS_PAGE_SIZE, type SongDeckFilter, type SongRow, type SongTab } from '../../shared/songs';
import { DICTIONARY } from '../shared/i18n';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Segmented } from '../ui/Segmented';
import { Select } from '../ui/Select';
import { Modal } from './Modal';
import { SongEditDialog } from './SongEditDialog';
import { SongListRow, type CheckState } from './SongListRow';
import listStyles from './SongListRow.module.css';
import styles from './SongsScreen.module.css';
import { useSongs } from './useSongs';
import { useYears } from './useYears';
import { YearsBand } from './YearsBand';

const t = DICTIONARY.pl;
/** A typed search is sent this long after the last key. */
const SEARCH_DEBOUNCE_MS = 250;

/**
 * The name of an edition.
 * @param code - Edition code.
 */
const editionName = (code: EditionCode): string => EDITIONS.find((edition) => edition.code === code)?.name.pl ?? code;

type SongsScreenProps = {
  /** False in a running game (the speaker plays the turn). */
  canPreview: boolean;
  /** Back to the window that opened the list. */
  onClose: () => void;
  /** The tab the list opens on (the settings open it on "Niepewne"). */
  initialTab?: SongTab;
};

/**
 * The song list of the host (docs/mockups/Host-Songs-Years.dc.html): search, deck filter, tabs with the unsure count,
 * the "Lata z MusicBrainz" band, and one page of rows with the on/off switch, a preview and the year check per song.
 * Paged on the server, so all editions stay fast.
 * @param props - Preview switch, close callback and the first tab.
 * @returns the dialog.
 */
export const SongsScreen = ({ canPreview, onClose, initialTab = 'all' }: SongsScreenProps): ReactNode => {
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [deck, setDeck] = useState<SongDeckFilter>('picked');
  const [tab, setTab] = useState<SongTab>(initialTab);
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<SongRow | null>(null);
  const { status, failed, start, stop } = useYears();
  const job = status?.job;
  // A result saved by the check changes the rows and the counts: read the page again
  const refreshKey = job ? `${job.running}|${job.current?.trackId}|${job.done}|${job.unsure}` : undefined;
  const { data, loadFailed, problem, toggle, preview, stopPreview, save } = useSongs({
    q,
    deck,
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
  const checkOf = (trackId: string): CheckState =>
    job?.current?.trackId === trackId ? 'checking' : job?.queued.includes(trackId) ? 'queued' : 'idle';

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
        <label htmlFor="deck-filter" className={styles.deckLabel}>
          {t.songsDeckLabel}
        </label>
        <Select
          id="deck-filter"
          value={deck}
          data-testid="songs-deck"
          onChange={(event) => {
            setDeck(event.target.value as SongDeckFilter);
            setPage(1);
          }}
        >
          <option value="picked">{t.songsDeckPicked(data?.picked.length ?? 0)}</option>
          {(data?.available ?? []).map((code) => (
            <option key={code} value={code}>
              {editionName(code)}
            </option>
          ))}
          <option value="all">{t.songsDeckAll}</option>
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
            {t.songsCount(data.scope, data.disabled)}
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
          <span>{t.songsColumns.deck}</span>
          <span>{t.songsColumns.source}</span>
          <span className={styles.lastHead}>{t.songsColumns.preview}</span>
        </div>
        {data?.items.map((song) => (
          <SongListRow
            key={song.trackId}
            song={song}
            check={checkOf(song.trackId)}
            canPreview={canPreview}
            onToggle={(row) => void toggle(row)}
            onPreview={(row) => void preview(row)}
            onCheck={(row) => void start([row.trackId])}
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
          {data && data.total > 0 ? `${t.songsRange(first, last, data.total)} · ` : ''}
          {t.songsLiveNote}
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
          song={data?.items.find((row) => row.trackId === editing.trackId) ?? editing}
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
