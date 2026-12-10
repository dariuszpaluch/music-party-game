import { useEffect, useState, type ReactNode } from 'react';

import { EDITIONS, type EditionCode } from '../../shared/decks';
import { SONG_TABS, SONGS_PAGE_SIZE, type SongDeckFilter, type SongTab } from '../../shared/songs';
import { DICTIONARY } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import { Modal } from './Modal';
import styles from './SongsScreen.module.css';
import { useSongs } from './useSongs';

const t = DICTIONARY.pl;
/** A typed search is sent this long after the last key. */
const SEARCH_DEBOUNCE_MS = 250;
/** The years get these colours by their last digit, as on the cards. */
const YEAR_COLORS = [
  '#FFE15A',
  '#4FC3F7',
  '#FF6B9E',
  '#B8F15A',
  '#B992FF',
  '#FFA43A',
  '#3DDBB0',
  '#F7A8E0',
  '#E8C9A0',
  '#8EA6FF',
];

/**
 * The name of an edition.
 * @param code - Edition code.
 */
const editionName = (code: EditionCode): string => EDITIONS.find((edition) => edition.code === code)?.name.pl ?? code;

/**
 * The song list of the host (docs/mockups/Host-Songs.dc.html): search, deck filter, tabs, one page of rows with the
 * on/off switch and a preview. Paged on the server, so all editions stay fast.
 * @param props - `canPreview`: false in a running game (the speaker plays the turn); `onClose`: back to the settings.
 * @returns the dialog.
 */
export const SongsScreen = ({ canPreview, onClose }: { canPreview: boolean; onClose: () => void }): ReactNode => {
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [deck, setDeck] = useState<SongDeckFilter>('picked');
  const [tab, setTab] = useState<SongTab>('all');
  const [page, setPage] = useState(1);
  const { data, loadFailed, problem, toggle, preview } = useSongs({
    q,
    deck,
    tab,
    page,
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

  return (
    <Modal title={t.songsTitle} onClose={onClose} testId="songs" className={styles.dialog}>
      <p className={styles.lead}>{t.songsLead}</p>
      <div className={styles.filters}>
        <label htmlFor="song-search" className={styles.srOnly}>
          {t.songsSearchLabel}
        </label>
        <div className={styles.search}>
          <Icon name="search" size={18} />
          <input
            id="song-search"
            type="search"
            placeholder={t.songsSearchPlaceholder}
            value={search}
            data-testid="songs-search"
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <label htmlFor="deck-filter" className={styles.deckLabel}>
          {t.songsDeckLabel}
        </label>
        <select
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
        </select>
        <div role="group" aria-label={t.songsShow} className={styles.tabs}>
          {SONG_TABS.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={tab === key}
              data-testid={`songs-tab-${key}`}
              onClick={() => {
                setTab(key);
                setPage(1);
              }}
            >
              {t.songsTabs[key]}
            </button>
          ))}
        </div>
        {data && (
          <span className={styles.count} data-testid="songs-count">
            {t.songsCount(data.scope, data.disabled)}
          </span>
        )}
      </div>

      <section aria-label={t.songsTitle} className={styles.list}>
        <div className={`${styles.row} ${styles.head}`} aria-hidden="true">
          <span>{t.songsColumns.on}</span>
          <span>{t.songsColumns.year}</span>
          <span>{t.songsColumns.title}</span>
          <span>{t.songsColumns.artist}</span>
          <span>{t.songsColumns.deck}</span>
          <span>{t.songsColumns.source}</span>
          <span>{t.songsColumns.preview}</span>
        </div>
        {data?.items.map((song) => (
          <div key={song.trackId} className={styles.row} data-off={!song.enabled} data-testid="song-row">
            <button
              type="button"
              role="switch"
              aria-checked={song.enabled}
              aria-label={song.enabled ? t.songsSwitchOff(song.title) : t.songsSwitchOn(song.title)}
              className={styles.switch}
              data-testid="song-switch"
              onClick={() => void toggle(song)}
            >
              <span className={styles.track}>
                <span className={styles.knob} />
              </span>
              {song.enabled ? t.songsYes : t.songsNo}
            </button>
            <span className={styles.year} style={{ background: YEAR_COLORS[song.year % 10] }} data-testid="song-year">
              {song.year}
            </span>
            <span className={styles.title}>{song.title}</span>
            <span className={styles.sub}>{song.artist}</span>
            <span className={styles.deck}>
              {editionName(song.editions[0])}
              {song.editions.length > 1 && ` +${song.editions.length - 1}`}
            </span>
            <span className={styles.sub} data-testid="song-source">
              {t.songsSources[song.source]}
              {song.unsure && ` · ${t.songsUnsure}`}
            </span>
            <button
              type="button"
              className={styles.preview}
              aria-label={t.songsPreview(song.title)}
              title={canPreview ? undefined : t.songsPreviewInGame}
              disabled={!canPreview}
              data-testid="song-preview"
              onClick={() => void preview(song)}
            >
              <Icon name="play" size={16} />
            </button>
          </div>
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
          <button type="button" disabled={page <= 1} data-testid="songs-prev" onClick={() => setPage(page - 1)}>
            {t.songsPrev}
          </button>
          <button type="button" disabled={page >= lastPage} data-testid="songs-next" onClick={() => setPage(page + 1)}>
            {t.songsNext}
          </button>
          <button type="button" className={styles.back} data-testid="songs-close" onClick={onClose}>
            {t.songsBack}
          </button>
        </div>
      </footer>
    </Modal>
  );
};
