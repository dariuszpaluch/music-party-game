import { useState, type ReactNode } from 'react';

import { MAX_SONG_TEXT, type SongRow } from '../../../shared/songs';
import { CONFIRMED_YEAR_MAX, CONFIRMED_YEAR_MIN } from '../../../shared/years';
import { Button } from '../../ui/Button';
import { Chip, type ChipTone } from '../../ui/Chip';
import { Input } from '../../ui/Input';
import { Modal } from '../../ui/Modal';
import { Record } from '../../ui/Record';
import { YearFill } from '../../ui/SongCard';
import { useTvText } from '../tvLang';
import { CheckCell, type CheckState } from './CheckCell';
import { CheckStatus } from './CheckStatus';
import { FoundYears } from './FoundYears';
import styles from './SongEditDialog.module.css';
import type { SaveProblem, SongEdit } from './useSongs';
import { YearChoices } from './YearChoices';

export type YearChip = 'confirmed' | 'unsure';

const YEAR_CHIP_TONE: { [C in YearChip]: ChipTone } = { confirmed: 'blue', unsure: 'yellow' };

export const yearChipOf = (song: SongRow, yearText: string): YearChip | null => {
  if (yearText !== String(song.year) || song.source === 'confirmed') {
    return 'confirmed';
  }

  return song.unsure ? 'unsure' : null;
};

type SongEditDialogProps = {
  song: SongRow;
  canPreview: boolean;
  check: CheckState;
  /** Why the last Year check stopped. The dialog shows it only after a check that the host started here. */
  checkProblem?: string;
  onCheck: (song: SongRow) => void;
  /** Saves the edit. Resolves to a text for a failure, null when saved. */
  onSave: (song: SongRow, edit: SongEdit) => Promise<SaveProblem>;
  onPreview: (song: SongRow) => Promise<string | null>;
  onStopPreview: () => Promise<string | null>;
  onClose: () => void;
};

export const SongEditDialog = ({
  song,
  canPreview,
  check,
  checkProblem,
  onCheck,
  onSave,
  onPreview,
  onStopPreview,
  onClose,
}: SongEditDialogProps): ReactNode => {
  const t = useTvText();
  const e = t.songEdit;
  const [title, setTitle] = useState(song.title);
  const [artist, setArtist] = useState(song.artist);
  const [typedYear, setTypedYear] = useState<string>();
  const [hasChosenYear, setHasChosenYear] = useState(false);
  const [hasStartedCheck, setHasStartedCheck] = useState(false);
  const [error, setError] = useState('');
  const [listening, setListening] = useState(false);
  const [saving, setSaving] = useState(false);

  const yearText = typedYear ?? String(song.year);
  const year = Number(yearText);
  const yearChip = hasChosenYear ? 'confirmed' : yearChipOf(song, yearText);
  const chosenYear = yearChip === 'confirmed' ? year : null;

  const chooseYear = (choice: number): void => {
    setTypedYear(String(choice));
    setHasChosenYear(true);
  };

  const startCheck = (): void => {
    setHasStartedCheck(true);
    onCheck(song);
  };

  const close = (): void => {
    if (listening) {
      void onStopPreview();
    }

    onClose();
  };

  const toggleListen = async (): Promise<void> => {
    const problem = await (listening ? onStopPreview() : onPreview(song));
    setError(problem ?? '');

    if (!problem) {
      setListening(!listening);
    }
  };

  const save = async (): Promise<void> => {
    if (!title.trim() || !artist.trim()) {
      return setError(e.needText);
    }

    if (!Number.isInteger(year) || year < CONFIRMED_YEAR_MIN || year > CONFIRMED_YEAR_MAX) {
      return setError(e.badYear);
    }

    setError('');
    setSaving(true);
    const problem = await onSave(song, { title: title.trim(), artist: artist.trim(), year });
    setSaving(false);

    if (problem) {
      return setError(problem);
    }

    close();
  };

  return (
    <Modal title={e.title} onClose={close} testId="song-edit-dialog" className={styles.dialog}>
      <div className={styles.body}>
        <div className={styles.cover} data-testid="song-edit-cover" data-spinning={listening}>
          <YearFill year={Number.isInteger(year) && year > 0 ? year : null} radius={16} />
          <Record size={140} tone="gold" note spin={listening} />
        </div>
        <div className={styles.fields}>
          <Input
            tone="panel"
            label={e.songTitle}
            value={title}
            maxLength={MAX_SONG_TEXT}
            data-testid="song-edit-title"
            onChange={(event) => setTitle(event.target.value)}
          />
          <Input
            tone="panel"
            label={e.artist}
            value={artist}
            maxLength={MAX_SONG_TEXT}
            data-testid="song-edit-artist"
            onChange={(event) => setArtist(event.target.value)}
          />
          <div className={styles.yearBlock}>
            <div className={styles.yearHead}>
              <label htmlFor="song-edit-year" className={styles.yearLabel}>
                {e.year}
              </label>
              {yearChip && (
                <Chip
                  tone={YEAR_CHIP_TONE[yearChip]}
                  icon={yearChip === 'unsure' ? 'triangle-alert' : 'check'}
                  data-testid="song-edit-status"
                  data-status={yearChip}
                >
                  {e.status[yearChip]}
                </Chip>
              )}
            </div>
            <div className={styles.yearRow}>
              <Input
                id="song-edit-year"
                tone="panel"
                type="number"
                min={CONFIRMED_YEAR_MIN}
                max={CONFIRMED_YEAR_MAX}
                value={yearText}
                className={styles.year}
                data-testid="song-edit-year"
                onChange={(event) => setTypedYear(event.target.value)}
              />
              <CheckCell song={song} check={check} onCheck={startCheck} />
              <CheckStatus check={check} />
            </div>
            {song.unsure ? (
              <YearChoices song={song} chosenYear={chosenYear} onChoose={chooseYear} />
            ) : (
              <FoundYears song={song} />
            )}
            {hasStartedCheck && checkProblem && (
              <p className={styles.error} role="alert" data-testid="song-edit-check-problem">
                {checkProblem}
              </p>
            )}
          </div>
        </div>
      </div>
      {error && (
        <p className={styles.error} role="alert" data-testid="song-edit-error">
          {error}
        </p>
      )}
      <div className={styles.footer}>
        <Button
          variant={listening ? 'gold' : 'tonal'}
          icon={listening ? 'pause' : 'play'}
          pressed={listening}
          disabled={!canPreview}
          title={canPreview ? undefined : t.songsPreviewInGame}
          className={styles.listen}
          data-testid="song-edit-listen"
          onClick={() => void toggleListen()}
        >
          {listening ? e.stopListen : e.listen}
        </Button>
        <Button variant="secondary" data-testid="song-edit-cancel" onClick={close}>
          {e.cancel}
        </Button>
        <Button variant="primary" disabled={saving} data-testid="song-edit-save" onClick={() => void save()}>
          {saving ? e.saving : e.save}
        </Button>
      </div>
    </Modal>
  );
};
