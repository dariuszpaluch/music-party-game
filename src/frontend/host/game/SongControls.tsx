import type { ReactNode } from 'react';

import { VOLUME_MAX, type MusicStatus } from '../../../shared/music';
import { DICTIONARY } from '../../shared/i18n';
import { Icon } from '../../shared/Icon';
import styles from './SongControls.module.css';

const t = DICTIONARY.pl;
/** One press of "Ciszej" / "Głośniej" in percent points. */
export const VOLUME_STEP = 10;

/**
 * The song buttons of the host footer (docs/mockups/Main.dc.html): volume down and up with the value, "+15 s" and
 * "Powtórz turę". The volume is the maximum one of the settings (the header slider).
 * @param props - Music status and its volume action, what the game state allows, and the actions.
 * @returns the group of buttons.
 */
export const SongControls = ({
  status,
  setVolume,
  canSeek,
  canRepeat,
  disabled,
  onSeek,
  onRepeat,
}: {
  status: MusicStatus | undefined;
  setVolume: (percent: number) => Promise<void>;
  canSeek: boolean;
  canRepeat: boolean;
  disabled: boolean;
  onSeek: () => void;
  onRepeat: () => void;
}): ReactNode => {
  const volume = status?.volume ?? 0;
  const noVolume = !status?.speaker || status.devices.some((d) => d.id === status.speaker?.id && !d.supportsVolume);
  const step = (change: number) => () => void setVolume(Math.min(VOLUME_MAX, Math.max(0, volume + change)));
  return (
    <div className={styles.group} role="group" aria-label={t.songControls}>
      <button
        type="button"
        className={styles.button}
        aria-label={t.volumeDown}
        title={t.volumeDown}
        data-testid="volume-down"
        disabled={noVolume || volume <= 0}
        onClick={step(-VOLUME_STEP)}
      >
        <Icon name="volume-1" size={18} />
      </button>
      <span className={styles.value} data-testid="volume-value">
        {volume}%
      </span>
      <button
        type="button"
        className={styles.button}
        aria-label={t.volumeUp}
        title={t.volumeUp}
        data-testid="volume-up"
        disabled={noVolume || volume >= VOLUME_MAX}
        onClick={step(VOLUME_STEP)}
      >
        <Icon name="volume-2" size={18} />
      </button>
      {canSeek && (
        <button
          type="button"
          className={styles.wide}
          aria-label={t.seekForwardLabel}
          data-testid="seek-forward"
          disabled={disabled}
          onClick={onSeek}
        >
          <Icon name="fast-forward" size={18} />
          {t.seekForward}
        </button>
      )}
      {canRepeat && (
        <button type="button" className={styles.wide} data-testid="repeat-turn" disabled={disabled} onClick={onRepeat}>
          <Icon name="rotate-ccw" size={18} />
          {t.repeatTurn}
        </button>
      )}
    </div>
  );
};
