import { useEffect, useRef, useState, type ReactNode } from 'react';
import { VOLUME_MAX, type MusicStatus } from '../../shared/music';
import { DICTIONARY } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import { DeckPicker } from './DeckPicker';
import styles from './SettingsPanel.module.css';
import { useMusic } from './useMusic';

const t = DICTIONARY.pl;
/** The slider sends its value this long after the last move, not on every pixel. */
const VOLUME_DEBOUNCE_MS = 300;

/**
 * Volume slider: shows the value at once, tells the server after a short pause.
 * @param props - The saved volume and the save function.
 * @returns the control.
 */
const VolumeControl = ({ saved, onChange }: { saved: number; onChange: (percent: number) => void }): ReactNode => {
  const [value, setValue] = useState(saved);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <div className={styles.field}>
      <div className={styles.fieldHead}>
        <label htmlFor="volume" className={styles.label}>
          {t.volumeLabel}
        </label>
        <span className={styles.value} data-testid="volume-value">
          {value}%
        </span>
      </div>
      <input
        id="volume"
        type="range"
        min={0}
        max={VOLUME_MAX}
        value={value}
        data-testid="volume"
        onChange={(event) => {
          const next = Number(event.target.value);
          setValue(next);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => onChange(next), VOLUME_DEBOUNCE_MS);
        }}
      />
    </div>
  );
};

/**
 * The speaker part of the settings: the picker, the volume and Test.
 * @param props - Status and actions of `useMusic`.
 * @returns the controls.
 */
const SpeakerControls = ({
  status,
  pickSpeaker,
  setVolume,
  test,
}: { status: MusicStatus } & Pick<ReturnType<typeof useMusic>, 'pickSpeaker' | 'setVolume' | 'test'>): ReactNode => {
  const [testing, setTesting] = useState(false);
  // A picked speaker that Spotify no longer lists stays visible, so the host sees what is wrong
  const choice = status.speaker;
  const listed = status.devices.some((device) => device.id === choice?.id);
  return (
    <>
      <div className={styles.field}>
        <label htmlFor="speaker" className={styles.label}>
          {t.speakerLabel}
        </label>
        <select
          id="speaker"
          className={styles.select}
          data-testid="speaker"
          value={choice?.id ?? ''}
          onChange={(event) => void pickSpeaker(event.target.value)}
        >
          <option value="" disabled>
            {t.speakerPick}
          </option>
          {choice && !listed && <option value={choice.id}>{choice.name}</option>}
          {status.devices.map((device) => (
            <option key={device.id} value={device.id}>
              {device.name}
              {device.restricted ? ` (${t.speakerLocked})` : ''}
            </option>
          ))}
        </select>
      </div>
      <VolumeControl saved={status.volume} onChange={(percent) => void setVolume(percent)} />
      <button
        type="button"
        className={styles.test}
        data-testid="speaker-test"
        disabled={testing}
        onClick={() => {
          setTesting(true);
          test().finally(() => setTesting(false));
        }}
      >
        <Icon name="play" size={18} />
        {t.testSpeaker}
      </button>
    </>
  );
};

/**
 * The settings aside of the host lobby (docs/mockups/Host-Lobby.dc.html). Built so far: decks and the Spotify part.
 * @returns the panel.
 */
export const SettingsPanel = (): ReactNode => {
  const { status, problem, pickSpeaker, setVolume, test } = useMusic();
  const connected = status?.connected ?? false;
  return (
    <aside className={styles.panel} aria-labelledby="settings-title" data-testid="settings">
      <div className={styles.head}>
        <h2 id="settings-title" className={styles.title}>
          {t.settings}
        </h2>
        {status && (
          <span className={connected ? styles.connected : styles.disconnected} data-testid="spotify-state">
            {connected && <Icon name="check" size={16} strokeWidth={2.5} />}
            {connected ? t.spotifyConnected : t.spotifyNotConnected}
          </span>
        )}
      </div>
      <DeckPicker />
      {/* Slot: target cards (MPG 10) */}
      {status && !connected && (
        <a className={styles.connect} href="/api/host/spotify/login" data-testid="spotify-connect">
          {problem === 'token-invalid' ? t.reconnectSpotify : t.connectSpotify}
        </a>
      )}
      {status && connected && (
        <SpeakerControls status={status} pickSpeaker={pickSpeaker} setVolume={setVolume} test={test} />
      )}
      {problem && (
        <p className={styles.problem} role="alert" data-testid="music-problem">
          {t.musicProblems[problem]}
        </p>
      )}
      {/* Slot: Start (MPG 06), pinned to the bottom */}
    </aside>
  );
};
