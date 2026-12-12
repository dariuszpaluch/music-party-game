import { useEffect, useRef, useState, type ReactNode } from 'react';

import { MAX_SONG_TEXT, type SongRow } from '../../shared/songs';
import { FIXED_YEAR_MAX, FIXED_YEAR_MIN } from '../../shared/years';
import { DICTIONARY } from '../shared/i18n';
import { Button } from '../ui/Button';
import { Checkbox } from '../ui/Checkbox';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { Input } from '../ui/Input';
import { Record } from '../ui/Record';
import { YearFill } from '../ui/SongCard';
import { Modal } from './Modal';
import styles from './SongEditDialog.module.css';
import type { SongEdit } from './useSongs';

const t = DICTIONARY.pl;
const e = t.songEdit;

/** Where the year stands in the editor: the pill next to "Rok". */
export type YearStatus = 'musicbrainz' | 'manual' | 'conflict';

/**
 * The pill next to "Rok". A MusicBrainz year is green, a confirmed or changed year is blue, an unsure year that
 * MusicBrainz doubts is an orange conflict until the host picks the MusicBrainz year or confirms the data.
 * @param song - The song as the list shows it.
 * @param yearText - The year in the field.
 * @param confirmed - The "Potwierdź dane" box.
 * @returns the status, or null when there is nothing to say (an unchecked Spotify year, a printed card).
 */
export const yearStatusOf = (song: SongRow, yearText: string, confirmed: boolean): YearStatus | null => {
  // Same order as the server (`saveYear`): the MusicBrainz year wins, also with the box ticked
  if (song.mbYear !== undefined && yearText === String(song.mbYear)) return 'musicbrainz';
  if (confirmed) return 'manual';
  if (song.conflict) return 'conflict';
  if (yearText !== String(song.year)) return 'manual';
  if (song.source === 'musicbrainz') return 'musicbrainz';
  return song.source === 'manual' ? 'manual' : null;
};

/**
 * The one line under the year that says why it is unsure: both years, then the MusicBrainz reason.
 * @param song - The song as the list shows it.
 * @returns the line, or an empty string for a year that is not unsure.
 */
export const reasonLineOf = (song: SongRow): string => {
  if (!song.unsure) return '';
  const years = song.mbYear === undefined ? '' : `${t.yearsCsv} ${song.csvYear}, ${t.yearsMb} ${song.mbYear}`;
  const why = song.reason ? t.yearsReasons[song.reason] : '';
  return [years, why && why.charAt(0).toUpperCase() + why.slice(1)].filter(Boolean).join(' · ');
};

type SongEditDialogProps = {
  song: SongRow;
  /** False in a running game (the speaker plays the turn). */
  canPreview: boolean;
  /** Saves the edit. Resolves to `conflict` for a refused year, a text for another failure, null when saved. */
  onSave: (song: SongRow, edit: SongEdit) => Promise<'conflict' | string | null>;
  /** Plays or stops the song. Resolves to the problem text, if any. */
  onPreview: (song: SongRow) => Promise<string | null>;
  onStopPreview: () => Promise<string | null>;
  onClose: () => void;
};

/**
 * "Edytuj piosenkę" (canvas `Host-Songs-Years-Edit`): the LED record as the cover, and Tytuł, Wykonawca and Rok. A year
 * in conflict cannot be saved by mistake: the first "Zapisz" blocks and rings the year, the MusicBrainz button and the
 * "Potwierdź dane" box in orange until one of them settles it.
 * @param props - The song and what the buttons do.
 * @returns the dialog.
 */
export const SongEditDialog = ({
  song,
  canPreview,
  onSave,
  onPreview,
  onStopPreview,
  onClose,
}: SongEditDialogProps): ReactNode => {
  const [title, setTitle] = useState(song.title);
  const [artist, setArtist] = useState(song.artist);
  const [yearText, setYearText] = useState(String(song.year));
  const [confirmed, setConfirmed] = useState(false);
  const [tried, setTried] = useState(false);
  // A 409 means a conflict even when the row was opened before the look-up ended as one
  const [refused, setRefused] = useState(false);
  const [error, setError] = useState('');
  const [listening, setListening] = useState(false);
  const [saving, setSaving] = useState(false);

  const conflict = song.conflict || refused;
  const mbYear = song.mbYear;
  const year = Number(yearText);
  const picksMb = mbYear !== undefined && yearText === String(mbYear);
  const unresolved = conflict && !confirmed && !picksMb;
  const blocked = tried && unresolved;
  const status = yearStatusOf({ ...song, conflict }, yearText, confirmed);
  const reason = reasonLineOf(song);
  const yearRow = useRef<HTMLDivElement>(null);

  // The blocked "Zapisz" turns disabled while it has the focus: the focus goes to the way out
  useEffect(() => {
    if (blocked) yearRow.current?.querySelector('button')?.focus();
  }, [blocked]);

  const close = (): void => {
    if (listening) void onStopPreview();
    onClose();
  };

  const toggleListen = async (): Promise<void> => {
    const problem = await (listening ? onStopPreview() : onPreview(song));
    setError(problem ?? '');
    if (!problem) setListening(!listening);
  };

  const save = async (): Promise<void> => {
    if (!title.trim() || !artist.trim()) return setError(e.needText);
    if (!Number.isInteger(year) || year < FIXED_YEAR_MIN || year > FIXED_YEAR_MAX) return setError(e.badYear);
    setError('');
    if (unresolved) return setTried(true);
    setSaving(true);
    const problem = await onSave(song, { title: title.trim(), artist: artist.trim(), year, confirmed });
    setSaving(false);
    if (problem === 'conflict') {
      setRefused(true);
      return setTried(true);
    }
    if (problem) return setError(problem);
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
                  tone={status === 'musicbrainz' ? 'teal' : status === 'manual' ? 'blue' : 'orange'}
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
              {conflict && !confirmed && mbYear !== undefined && (
                <Button
                  variant={picksMb ? 'gold' : 'tonal'}
                  pressed={picksMb}
                  badge={t.yearsMb}
                  badgeTone="teal"
                  aria-label={e.useMb(mbYear)}
                  className={blocked ? styles.ring : undefined}
                  data-testid="song-edit-use-mb"
                  onClick={() => setYearText(String(mbYear))}
                >
                  {mbYear}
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
        {song.source !== 'manual' && (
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
