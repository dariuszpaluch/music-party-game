import type { ReactNode } from 'react';

import { SEEK_STEP_MS, VOLUME_MAX, type MusicStatus } from '../../../shared/music';
import { DICTIONARY } from '../../shared/i18n';
import { formatSongProgress, useSongTime } from '../../shared/songTime';
import { Button } from '../../ui/Button';
import { Record } from '../../ui/Record';
import styles from './SongControls.module.css';

const t = DICTIONARY.pl;
/** One press of "Ciszej" / "Głośniej" in percent points. */
export const VOLUME_STEP = 10;

/**
 * The music bar of the host footer (canvas `UI-SongControls`): the LED record that turns while the music plays, "Gra
 * teraz" or "Pauza" with the status, volume down and up with the value, "Pauza / Wznów", "+15 s", "Pomiń piosenkę" and
 * "Powtórz turę". The volume is the one that plays now: the guess volume while players guess, the maximum one otherwise.
 * @param props - Music status and its volume action, the state of the game, what it allows, and the actions.
 * @returns the bar.
 */
export const SongControls = ({
  status,
  guessVolume,
  setVolume,
  setGuessVolume,
  paused,
  songId,
  startMs,
  durationMs,
  revealed,
  canSeek,
  canRepeat,
  canSkip,
  disabled,
  onTogglePause,
  onSeek,
  onRepeat,
  onSkip,
}: {
  status: MusicStatus | undefined;
  /** The volume that plays now: the guess volume until the reveal, the maximum volume at the reveal. */
  guessVolume: boolean;
  setVolume: (percent: number) => Promise<void>;
  setGuessVolume: (percent: number) => Promise<void>;
  /** The game is paused: the record stands still and "Pauza" becomes "Wznów". */
  paused: boolean;
  /** Names the song of the turn: a new song starts the time at `startMs`. */
  songId: string | null;
  /** Where the speaker starts a song, in ms (the song start of the settings). */
  startMs: number;
  /** Length of the song in ms, or null when the speaker does not say (only the time shows then). */
  durationMs: number | null;
  /** The song is revealed: the status starts with "odsłona". */
  revealed: boolean;
  canSeek: boolean;
  canRepeat: boolean;
  canSkip: boolean;
  disabled: boolean;
  onTogglePause: () => void;
  /** Resolves when the speaker was asked; "+15 s" then moves the shown time. */
  onSeek: () => Promise<void>;
  onRepeat: () => void;
  onSkip: () => void;
}): ReactNode => {
  // The time ticks here, not in the game screen: a render every second would redraw the whole TV
  const song = useSongTime(songId, paused, startMs);
  const time = formatSongProgress(song.elapsedMs, durationMs);
  const statusText = revealed ? `${t.songReveal} · ${time}` : time;
  const volume = (guessVolume ? status?.guessVolume : status?.volume) ?? 0;
  const setPlaying = guessVolume ? setGuessVolume : setVolume;
  const noVolume = !status?.speaker || status.devices.some((d) => d.id === status.speaker?.id && !d.supportsVolume);
  const step = (change: number) => () => void setPlaying(Math.min(VOLUME_MAX, Math.max(0, volume + change)));
  return (
    <div className={styles.group} role="group" aria-label={t.songControls}>
      <div className={styles.now}>
        <Record size={30} spin={!paused} />
        <span className={styles.nowText}>
          <b>{paused ? t.pause : t.songNow}</b>
          <span data-testid="song-status">{statusText}</span>
        </span>
      </div>
      <Button
        variant="ghost"
        icon="volume-1"
        aria-label={t.volumeDown}
        title={t.volumeDown}
        data-testid="volume-down"
        disabled={noVolume || volume <= 0}
        onClick={step(-VOLUME_STEP)}
      />
      <span className={styles.value} data-testid="volume-value">
        {volume}%
      </span>
      <Button
        variant="ghost"
        icon="volume-2"
        aria-label={t.volumeUp}
        title={t.volumeUp}
        data-testid="volume-up"
        disabled={noVolume || volume >= VOLUME_MAX}
        onClick={step(VOLUME_STEP)}
      />
      <span className={styles.divider} aria-hidden="true" />
      <Button
        variant="ghost"
        icon={paused ? 'play' : 'pause'}
        data-testid="pause-toggle"
        disabled={disabled}
        onClick={onTogglePause}
      >
        {paused ? t.resume : t.pause}
      </Button>
      {canSeek && (
        <Button
          variant="ghost"
          icon="fast-forward"
          aria-label={t.seekForwardLabel}
          data-testid="seek-forward"
          disabled={disabled}
          onClick={() => void onSeek().then(() => song.add(SEEK_STEP_MS))}
        >
          {t.seekForward}
        </Button>
      )}
      {canSkip && (
        <Button
          variant="ghost"
          icon="skip-forward"
          sub={t.disableSongHint}
          data-testid="disable-song"
          disabled={disabled}
          onClick={onSkip}
        >
          {t.disableSong}
        </Button>
      )}
      {canRepeat && (
        <Button
          variant="ghost"
          icon="rotate-ccw"
          aria-label={t.repeatTurn}
          title={t.repeatTurn}
          data-testid="repeat-turn"
          disabled={disabled}
          onClick={onRepeat}
        />
      )}
    </div>
  );
};
