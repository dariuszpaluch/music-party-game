import type { ReactNode, Ref } from 'react';

import { SEEK_STEP_MS, VOLUME_MAX, type MusicStatus } from '../../../shared/music';
import { formatSongProgress, useSongTime } from '../../shared/songTime';
import type { ActionResult } from '../../shared/useAction';
import { Button } from '../../ui/Button';
import { Record } from '../../ui/Record';
import { isVolumeLocked } from '../isVolumeLocked';
import { useTvText } from '../tvLang';
import styles from './SongControls.module.css';

export const VOLUME_STEP = 10;

/** The volume slider changes the volume that plays now: the Quiet volume until the reveal, the Reveal volume after. */
export const SongControls = ({
  status,
  quietVolumePlays,
  setRevealVolume,
  setQuietVolume,
  paused,
  pauseToggleRef,
  songId,
  songPlayId,
  startMs,
  durationMs,
  revealed,
  isPlacing,
  canSeek,
  canRepeat,
  canOmitSong,
  disabled,
  onTogglePause,
  onSeek,
  onRepeat,
  onOmitSong,
}: {
  status: MusicStatus | undefined;
  quietVolumePlays: boolean;
  setRevealVolume: (percent: number) => Promise<void>;
  setQuietVolume: (percent: number) => Promise<void>;
  paused: boolean;
  pauseToggleRef?: Ref<HTMLButtonElement>;
  /** A new song or a new `songPlayId` restarts the shown time at `startMs`. */
  songId: string;
  /** Null when the server does not know the play: the shown time then goes on. */
  songPlayId: string | null;
  startMs: number;
  /** Length of the song in ms, or null when the speaker does not say (only the time shows then). */
  durationMs: number | null;
  revealed: boolean;
  /** Only the placing step has the Omit song and Repeat turn buttons. */
  isPlacing: boolean;
  canSeek: boolean;
  canRepeat: boolean;
  canOmitSong: boolean;
  disabled: boolean;
  /** Can run also while `disabled`: the button then only looks locked, so it keeps the keyboard focus. */
  onTogglePause: () => void;
  /** The shown time moves only when it gives `accepted`. */
  onSeek: () => Promise<ActionResult>;
  onRepeat: () => void;
  onOmitSong: () => void;
}): ReactNode => {
  const t = useTvText();
  const song = useSongTime({ songId, songPlayId, startMs, paused });
  const time = formatSongProgress(song.elapsedMs, durationMs);
  const volume = (quietVolumePlays ? status?.quietVolume : status?.revealVolume) ?? 0;
  const setPlaying = quietVolumePlays ? setQuietVolume : setRevealVolume;
  const noVolume = !status || isVolumeLocked(status) || !(status.speaker || status.canPlaySongFiles);

  const seek = (): void =>
    void onSeek().then((result) => {
      if (result === 'accepted') {
        song.add(SEEK_STEP_MS);
      }
    });

  const step = (change: number) => () => void setPlaying(Math.min(VOLUME_MAX, Math.max(0, volume + change)));

  return (
    <div className={styles.group} role="group" aria-label={t.songControls}>
      <div className={styles.now}>
        <Record size={30} spin={!paused} />
        <span className={styles.nowText}>
          <b>{paused ? t.pause : t.songNow}</b>
          <span data-testid="song-status">
            {revealed && `${t.songReveal} · `}
            <span className={styles.time}>{time}</span>
          </span>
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
        ref={pauseToggleRef}
        variant="ghost"
        icon={paused ? 'play' : 'pause'}
        data-testid="pause-toggle"
        aria-disabled={disabled}
        onClick={onTogglePause}
      >
        {paused ? t.resume : t.pause}
      </Button>
      <Button
        variant="ghost"
        icon="fast-forward"
        aria-label={t.seekForwardLabel}
        data-testid="seek-forward"
        disabled={disabled || !canSeek}
        onClick={seek}
      >
        {t.seekForward}
      </Button>
      {isPlacing && (
        <Button
          variant="ghost"
          icon="skip-forward"
          sub={t.omitSongHint}
          data-testid="omit-song"
          disabled={disabled || !canOmitSong}
          onClick={onOmitSong}
        >
          {t.omitSong}
        </Button>
      )}
      {isPlacing && (
        <Button
          variant="ghost"
          icon="rotate-ccw"
          aria-label={t.repeatTurn}
          title={t.repeatTurn}
          data-testid="repeat-turn"
          disabled={disabled || !canRepeat}
          onClick={onRepeat}
        />
      )}
    </div>
  );
};
