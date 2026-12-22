import type { ReactNode } from 'react';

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
import { YearChoices } from './YearChoices';

export type CheckState = 'idle' | 'checking' | 'queued';

/** The id of the first control of a row. */
export const songRowInputId = (spotifyId: string): string => `song-select-${spotifyId}`;

type SongListRowProps = {
  song: SongRow;
  /** Without it, the row has no Collection column. */
  collectionName?: string;
  check: CheckState;
  isSelected: boolean;
  canPreview: boolean;
  canConfirmYear: boolean;
  onSelect: (song: SongRow) => void;
  onToggle: (song: SongRow) => void;
  onPreview: (song: SongRow) => void;
  onCheck: (song: SongRow) => void;
  onEdit: (song: SongRow) => void;
  /** Writes the year as a Confirmed year into the collection files. */
  onConfirmYear: (song: SongRow, year: number) => void;
};

const SourceCell = ({ song, check }: Pick<SongListRowProps, 'song' | 'check'>): ReactNode => {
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
      <Chip tone="yellow" size="sm" icon="triangle-alert" data-testid="song-source">
        {t.songEdit.status.unsure}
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

const aiStatus = (t: Dictionary, { proposedAi }: SongRow): string => {
  if (proposedAi === undefined) {
    return t.songsAiNotAsked;
  }

  return proposedAi === 'unknown' ? t.songsAiNone : `${t.yearProviderNames.ai} ${proposedAi}`;
};

/** The years that MusicBrainz and AI gave. Nothing when the file has none. */
export const FoundYears = ({ song }: Pick<SongListRowProps, 'song'>): ReactNode => {
  const t = useTvText();
  // The file keeps no MusicBrainz year for an auto-confirmed song: it is the year of the song.
  const musicBrainzYear = song.source === 'auto-confirmed' ? song.year : song.proposedMusicBrainz;

  if (musicBrainzYear === undefined && song.proposedAi === undefined) {
    return null;
  }

  return (
    <span className={styles.foundYears} data-testid="song-found-years">
      {musicBrainzYear !== undefined && `${t.yearProviderNames.musicBrainz} ${musicBrainzYear} · `}
      {aiStatus(t, song)}
    </span>
  );
};

const checkLabel = (t: Dictionary, check: CheckState, song: SongRow): string => {
  if (check === 'queued') {
    return t.songsQueued;
  }

  return song.isChecked ? t.songsRecheck : t.songsCheck;
};

/** The button that checks the year. Nothing when the year is confirmed. */
export const CheckCell = ({
  song,
  check,
  onCheck,
}: Pick<SongListRowProps, 'song' | 'check' | 'onCheck'>): ReactNode => {
  const t = useTvText();

  if (song.source === 'confirmed' || song.source === 'auto-confirmed') {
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
  canConfirmYear,
  onSelect,
  onToggle,
  onPreview,
  onCheck,
  onEdit,
  onConfirmYear,
}: SongListRowProps): ReactNode => {
  const t = useTvText();

  return (
    <div
      className={`${styles.row} ${collectionName === undefined ? styles.cols : styles.colsWithCollection}`}
      data-off={!song.switchedOn}
      data-check={check}
      data-selected={isSelected}
      data-testid="song-row"
    >
      <Checkbox
        id={songRowInputId(song.spotifyId)}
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
      <span className={styles.title}>{song.title}</span>
      <span className={styles.sub}>{song.artist}</span>
      <span className={styles.year} data-testid="song-year">
        <YearFill year={song.year} radius={8} className={styles.yearFill} />
        {song.year}
      </span>
      <span className={styles.source}>
        <SourceCell song={song} check={check} />
        {check === 'idle' && !song.unsure && <FoundYears song={song} />}
      </span>
      {collectionName !== undefined && (
        <span className={styles.collection} data-testid="song-collection">
          {collectionName}
          {song.collections.length > 1 && ` +${song.collections.length - 1}`}
        </span>
      )}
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
      {song.unsure && (
        <div className={styles.choice}>
          <YearChoices song={song} disabled={!canConfirmYear} onChoose={(year) => onConfirmYear(song, year)}>
            <Button size="sm" variant="ghost" icon="pencil" data-testid="song-type-year" onClick={() => onEdit(song)}>
              {t.songsTypeYear}
            </Button>
          </YearChoices>
        </div>
      )}
    </div>
  );
};
