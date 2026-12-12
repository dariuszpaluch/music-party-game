import type { ReactNode } from 'react';

import { EDITIONS, type EditionCode } from '../../shared/decks';
import { isChecked, type SongRow } from '../../shared/songs';
import { DICTIONARY } from '../shared/i18n';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { YearFill } from '../ui/SongCard';
import { Switch } from '../ui/Switch';
import styles from './SongListRow.module.css';
import { Spinner } from './Spinner';

const t = DICTIONARY.pl;

/**
 * The name of an edition.
 * @param code - Edition code.
 */
const editionName = (code: EditionCode): string => EDITIONS.find((edition) => edition.code === code)?.name.pl ?? code;

/** Where the year check is for one song. */
export type CheckState = 'idle' | 'checking' | 'queued';

type SongListRowProps = {
  song: SongRow;
  check: CheckState;
  /** False in a running game: the speaker plays the turn. */
  canPreview: boolean;
  onToggle: (song: SongRow) => void;
  onPreview: (song: SongRow) => void;
  onCheck: (song: SongRow) => void;
  /** Opens the song editor. Without it the pencil and the "niepewny" chip are off (the editor comes with its own ticket). */
  onEdit?: (song: SongRow) => void;
};

/**
 * The "Rok z" cell: where the year comes from, or that it is being checked or waits in the queue.
 * @param props - The song, its check state and the edit handler.
 * @returns the cell content.
 */
const SourceCell = ({ song, check, onEdit }: Pick<SongListRowProps, 'song' | 'check' | 'onEdit'>): ReactNode => {
  if (check === 'checking') {
    return (
      <span className={styles.working} data-testid="song-source">
        <Spinner />
        {t.songsChecking}
      </span>
    );
  }
  if (check === 'queued') {
    return (
      <span className={styles.waiting} data-testid="song-source">
        <Icon name="clock" size={16} />
        {t.songsQueued}
      </span>
    );
  }
  if (song.unsure) {
    return (
      <Chip
        tone="orange"
        size="sm"
        icon="triangle-alert"
        iconRight="pencil"
        aria-label={t.songsUnsureEdit(song.title)}
        title={onEdit ? undefined : t.songsEditSoon}
        disabled={!onEdit}
        data-testid="song-source"
        onClick={() => onEdit?.(song)}
      >
        {t.songsUnsure}
      </Chip>
    );
  }
  return (
    <span className={styles[`source-${song.source}`]} data-testid="song-source">
      {song.source === 'musicbrainz' && <Icon name="check" size={16} strokeWidth={2.6} />}
      {t.songsSources[song.source]}
    </span>
  );
};

/**
 * The check button of a row, or a grey note for a year the check never touches (printed card, fixed by hand).
 * @param props - The song, its check state and the click handler.
 * @returns the cell content.
 */
const CheckCell = ({ song, check, onCheck }: Pick<SongListRowProps, 'song' | 'check' | 'onCheck'>): ReactNode => {
  if (song.source === 'card' || song.source === 'manual') {
    return <span className={styles.note}>{t.songsNoCheck[song.source]}</span>;
  }
  const checked = isChecked(song);
  return (
    <Button
      variant={check === 'checking' ? 'gold' : 'tonal'}
      full
      loading={check === 'checking'}
      disabled={check !== 'idle'}
      aria-label={checked ? t.songsRecheckAria(song.title) : t.songsCheckAria(song.title)}
      data-testid="song-check"
      onClick={() => onCheck(song)}
    >
      {check === 'queued' ? t.songsQueued : checked ? t.songsRecheck : t.songsCheck}
    </Button>
  );
};

/**
 * One song of the list: the on/off switch, the year, title, artist, deck, where the year comes from, and the
 * "Odsłuch", edit and check buttons.
 * @param props - The song and what its buttons do.
 * @returns the row.
 */
export const SongListRow = ({
  song,
  check,
  canPreview,
  onToggle,
  onPreview,
  onCheck,
  onEdit,
}: SongListRowProps): ReactNode => (
  <div className={`${styles.row} ${styles.cols}`} data-off={!song.enabled} data-check={check} data-testid="song-row">
    <Switch
      checked={song.enabled}
      onChange={() => onToggle(song)}
      onLabel={t.songsYes}
      offLabel={t.songsNo}
      aria-label={t.songsSwitchName(song.title)}
      data-testid="song-switch"
    />
    <span className={styles.year} data-testid="song-year">
      <YearFill year={song.year} radius={8} />
      {song.year}
    </span>
    <span className={styles.title}>{song.title}</span>
    <span className={styles.sub}>{song.artist}</span>
    <span className={styles.deck}>
      {editionName(song.editions[0])}
      {song.editions.length > 1 && ` +${song.editions.length - 1}`}
    </span>
    <span className={styles.source}>
      <SourceCell song={song} check={check} onEdit={onEdit} />
    </span>
    <div className={styles.actions}>
      <Button
        icon="play"
        aria-label={t.songsPreview(song.title)}
        title={canPreview ? undefined : t.songsPreviewInGame}
        disabled={!canPreview}
        data-testid="song-preview"
        onClick={() => onPreview(song)}
      />
      <Button
        icon="pencil"
        aria-label={t.songsEdit(song.title)}
        title={onEdit ? undefined : t.songsEditSoon}
        disabled={!onEdit}
        data-testid="song-edit"
        onClick={() => onEdit?.(song)}
      />
      <span className={styles.check}>
        <CheckCell song={song} check={check} onCheck={onCheck} />
      </span>
    </div>
  </div>
);
