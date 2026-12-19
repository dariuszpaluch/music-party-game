import { useEffect, useRef, useState, type ReactNode } from 'react';

import { MAX_SONG_TEXT, type SongRow } from '../../shared/songs';
import { FIXED_YEAR_MAX, FIXED_YEAR_MIN } from '../../shared/years';
import type { Dictionary } from '../shared/i18n';
import { Button } from '../ui/Button';
import { Checkbox } from '../ui/Checkbox';
import { Chip, type ChipTone } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { Input } from '../ui/Input';
import { Record } from '../ui/Record';
import { YearFill } from '../ui/SongCard';
import { Modal } from './Modal';
import styles from './SongEditDialog.module.css';
import { useTvText } from './tvLang';
import type { SaveProblem, SongEdit } from './useSongs';

export type YearStatus = 'musicbrainz' | 'fixed' | 'conflict';

const STATUS_TONE: { [S in YearStatus]: ChipTone } = { musicbrainz: 'teal', fixed: 'blue', conflict: 'orange' };

export const yearStatusOf = (song: SongRow, yearText: string, confirmed: boolean): YearStatus | null => {
  if (song.originalYear !== undefined && yearText === String(song.originalYear)) {
    return 'musicbrainz';
  }

  if (confirmed) {
    return 'fixed';
  }

  if (song.conflict) {
    return 'conflict';
  }

  if (yearText !== String(song.year)) {
    return 'fixed';
  }

  if (song.source === 'musicbrainz') {
    return 'musicbrainz';
  }

  return song.source === 'fixed' ? 'fixed' : null;
};

export const reasonLineOf = (t: Dictionary, song: SongRow): string => {
  if (!song.unsure) {
    return '';
  }

  const years =
    song.originalYear === undefined
      ? ''
      : `${t.yearsCollection} ${song.collectionYear}, ${t.yearsMb} ${song.originalYear}`;
  const why = song.reason ? t.yearsReasons[song.reason] : '';

  return [years, why && why.charAt(0).toUpperCase() + why.slice(1)].filter(Boolean).join(' · ');
};

type SongEditDialogProps = {
  song: SongRow;
  canPreview: boolean;
  /** Saves the edit. Resolves to `conflict` for a refused year, a text for another failure, null when saved. */
  onSave: (song: SongRow, edit: SongEdit) => Promise<SaveProblem>;
  onPreview: (song: SongRow) => Promise<string | null>;
  onStopPreview: () => Promise<string | null>;
  onClose: () => void;
};

export const SongEditDialog = ({
  song,
  canPreview,
  onSave,
  onPreview,
  onStopPreview,
  onClose,
}: SongEditDialogProps): ReactNode => {
  const t = useTvText();
  const e = t.songEdit;
  const [title, setTitle] = useState(song.title);
  const [artist, setArtist] = useState(song.artist);
  const [yearText, setYearText] = useState(String(song.year));
  const [confirmed, setConfirmed] = useState(false);
  const [tried, setTried] = useState(false);
  const [refused, setRefused] = useState(false);
  const [error, setError] = useState('');
  const [listening, setListening] = useState(false);
  const [saving, setSaving] = useState(false);

  const conflict = song.conflict || refused;
  const originalYear = song.originalYear;
  const year = Number(yearText);
  const usesOriginalYear = originalYear !== undefined && yearText === String(originalYear);
  const unresolved = conflict && !confirmed && !usesOriginalYear;
  const blocked = tried && unresolved;
  const status = yearStatusOf({ ...song, conflict }, yearText, confirmed);
  const reason = reasonLineOf(t, song);
  const yearRow = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (blocked) {
      yearRow.current?.querySelector('button')?.focus();
    }
  }, [blocked]);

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

    if (!Number.isInteger(year) || year < FIXED_YEAR_MIN || year > FIXED_YEAR_MAX) {
      return setError(e.badYear);
    }

    setError('');

    if (unresolved) {
      return setTried(true);
    }

    setSaving(true);
    const problem = await onSave(song, { title: title.trim(), artist: artist.trim(), year, confirmed });
    setSaving(false);

    if (problem === 'conflict') {
      setRefused(true);

      return setTried(true);
    }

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
              {status && (
                <Chip
                  tone={STATUS_TONE[status]}
                  icon={status === 'conflict' ? 'triangle-alert' : 'check'}
                  data-testid="song-edit-status"
                  data-status={status}
                >
                  {e.status[status]}
                </Chip>
              )}
            </div>
            <div ref={yearRow} className={styles.yearRow}>
              <Input
                id="song-edit-year"
                tone="panel"
                type="number"
                min={FIXED_YEAR_MIN}
                max={FIXED_YEAR_MAX}
                value={yearText}
                warn={blocked}
                className={styles.year}
                data-testid="song-edit-year"
                onChange={(event) => setYearText(event.target.value)}
              />
              {conflict && !confirmed && originalYear !== undefined && (
                <Button
                  variant={usesOriginalYear ? 'gold' : 'tonal'}
                  pressed={usesOriginalYear}
                  badge={t.yearsMb}
                  badgeTone="teal"
                  aria-label={e.useMb(originalYear)}
                  className={blocked ? styles.ring : undefined}
                  data-testid="song-edit-use-mb"
                  onClick={() => setYearText(String(originalYear))}
                >
                  {originalYear}
                </Button>
              )}
            </div>
            {reason && (
              <p className={styles.reason} data-testid="song-edit-reason">
                {reason}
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
      {blocked && (
        <div className={styles.blocked} role="alert" data-testid="song-edit-blocked">
          <Icon name="triangle-alert" size={20} />
          <span>
            <b>{e.blocked}</b>
            {e.blockedHow}
          </span>
        </div>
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
        {song.source !== 'fixed' && (
          <label className={`${styles.confirm} ${blocked ? styles.ring : ''}`}>
            <Checkbox
              checked={confirmed}
              data-testid="song-edit-confirm"
              onChange={(event) => setConfirmed(event.target.checked)}
            />
            {e.confirm}
          </label>
        )}
        <Button variant="secondary" data-testid="song-edit-cancel" onClick={close}>
          {e.cancel}
        </Button>
        <Button variant="primary" disabled={blocked || saving} data-testid="song-edit-save" onClick={() => void save()}>
          {saving ? e.saving : e.save}
        </Button>
      </div>
    </Modal>
  );
};
