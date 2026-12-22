import { useState, type ReactNode } from 'react';

import type { SongRow } from '../../shared/songs';
import type { Dictionary } from '../shared/i18n';
import { Button } from '../ui/Button';
import { Checkbox } from '../ui/Checkbox';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { YearFill } from '../ui/SongCard';
import { Spinner } from '../ui/Spinner';
import { Switch } from '../ui/Switch';
import styles from './SongListRow.module.css';
import { useTvText } from './tvLang';

export type CheckState = 'idle' | 'checking' | 'queued';

type SongListRowProps = {
  song: SongRow;
  collectionName: string;
  check: CheckState;
  isSelected: boolean;
  canPreview: boolean;
  onSelect: (song: SongRow) => void;
  onToggle: (song: SongRow) => void;
  onPreview: (song: SongRow) => void;
  onCheck: (song: SongRow) => void;
  onEdit: (song: SongRow) => void;
  /** Writes the year as a Confirmed year into the collection files. */
  onConfirmYear: (song: SongRow, year: number) => void;
};

type SourceCellProps = Pick<SongListRowProps, 'song' | 'check'> & { isChoosing: boolean; onChoose: () => void };

const SourceCell = ({ song, check, isChoosing, onChoose }: SourceCellProps): ReactNode => {
  const t = useTvText();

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
        aria-label={t.songsUnsureYearChoose(song.year, song.proposedMusicBrainz)}
        aria-expanded={isChoosing}
        data-testid="song-source"
        onClick={onChoose}
      >
        {t.songsUnsureYear(song.proposedMusicBrainz)}
      </Chip>
    );
  }

  return (
    <span className={styles[`source-${song.source}`]} data-testid="song-source">
      {(song.source === 'confirmed' || song.source === 'auto-confirmed') && (
        <Icon name="check" size={16} strokeWidth={2.6} />
      )}
      {t.songsSources[song.source]}
    </span>
  );
};

const YearChoice = ({
  song,
  onEdit,
  onConfirmYear,
}: Pick<SongListRowProps, 'song' | 'onEdit' | 'onConfirmYear'>): ReactNode => {
  const t = useTvText();
  const { proposedMusicBrainz } = song;

  return (
    <div className={styles.choice} role="group" aria-label={t.songsYearChoice} data-testid="song-year-choice">
      <span className={styles.choiceText}>
        {proposedMusicBrainz === undefined ? t.songsNoMatchChoice : t.songsOtherYearChoice}
      </span>
      <Button size="sm" data-testid="song-keep-year" onClick={() => onConfirmYear(song, song.year)}>
        {t.songsKeepYear(song.year)}
      </Button>
      {proposedMusicBrainz !== undefined && (
        <Button size="sm" data-testid="song-use-musicbrainz" onClick={() => onConfirmYear(song, proposedMusicBrainz)}>
          {t.songsUseMusicBrainz(proposedMusicBrainz)}
        </Button>
      )}
      <Button size="sm" variant="ghost" icon="pencil" data-testid="song-type-year" onClick={() => onEdit(song)}>
        {t.songsTypeYear}
      </Button>
    </div>
  );
};

const checkLabel = (t: Dictionary, check: CheckState, song: SongRow): string => {
  if (check === 'queued') {
    return t.songsQueued;
  }

  return song.isChecked ? t.songsRecheck : t.songsCheck;
};

const CheckCell = ({ song, check, onCheck }: Pick<SongListRowProps, 'song' | 'check' | 'onCheck'>): ReactNode => {
  const t = useTvText();

  if (song.source === 'confirmed') {
    return null;
  }

  return (
    <Button
      variant="tonal"
      full
      loading={check === 'checking'}
      disabled={check !== 'idle'}
      aria-label={song.isChecked ? t.songsRecheckAria(song.title) : t.songsCheckAria(song.title)}
      data-testid="song-check"
      onClick={() => onCheck(song)}
    >
      {checkLabel(t, check, song)}
    </Button>
  );
};

export const SongListRow = ({
  song,
  collectionName,
  check,
  isSelected,
  canPreview,
  onSelect,
  onToggle,
  onPreview,
  onCheck,
  onEdit,
  onConfirmYear,
}: SongListRowProps): ReactNode => {
  const t = useTvText();
  const [isChoosing, setIsChoosing] = useState(false);

  return (
    <div
      className={`${styles.row} ${styles.cols}`}
      data-off={!song.switchedOn}
      data-check={check}
      data-selected={isSelected}
      data-testid="song-row"
    >
      <Checkbox
        checked={isSelected}
        aria-label={t.songsSelect(song.title)}
        data-testid="song-select"
        onChange={() => onSelect(song)}
      />
      <Switch
        checked={song.switchedOn}
        onChange={() => onToggle(song)}
        onLabel={t.songsYes}
        offLabel={t.songsNo}
        aria-label={t.songsSwitchName(song.title)}
        data-testid="song-switch"
      />
      <span className={styles.year} data-testid="song-year">
        <YearFill year={song.year} radius={8} className={styles.yearFill} />
        {song.year}
      </span>
      <span className={styles.title}>{song.title}</span>
      <span className={styles.sub}>{song.artist}</span>
      <span className={styles.collection}>
        {collectionName}
        {song.collections.length > 1 && ` +${song.collections.length - 1}`}
      </span>
      <span className={styles.source}>
        <SourceCell song={song} check={check} isChoosing={isChoosing} onChoose={() => setIsChoosing(!isChoosing)} />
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
          data-testid="song-edit"
          onClick={() => onEdit(song)}
        />
        <span className={styles.check}>
          <CheckCell song={song} check={check} onCheck={onCheck} />
        </span>
      </div>
      {isChoosing && song.unsure && <YearChoice song={song} onEdit={onEdit} onConfirmYear={onConfirmYear} />}
    </div>
  );
};
