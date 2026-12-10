import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';

import type { GameSettings } from '../../shared/game';
import { LOGIN_PARAM, LOGIN_PROBLEMS, VOLUME_MAX, type LoginProblem, type MusicStatus } from '../../shared/music';
import { DICTIONARY } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import { DeckPicker } from './DeckPicker';
import { SettingsDialog } from './SettingsDialog';
import styles from './SettingsPanel.module.css';
import { StartButton } from './StartButton';
import { useDecks } from './useDecks';
import { useMusic } from './useMusic';

const t = DICTIONARY.pl;
/** The slider sends its value this long after the last move, not on every pixel. */
const VOLUME_DEBOUNCE_MS = 300;

type RangeControlProps = {
  id: string;
  label: string;
  min: number;
  max: number;
  /** Written after the value, e.g. "%". */
  unit?: string;
  saved: number;
  disabled?: boolean;
  onChange: (value: number) => void;
};

/**
 * State of a slider: shows the value at once, tells the server after a short pause or on release. Follows a saved
 * value changed by another slider of the same setting.
 * @param saved - The value the server has.
 * @param onChange - Saves a value.
 * @returns the shown value and the props of the `<input type="range">`.
 */
export const useSlider = (saved: number, onChange: (value: number) => void) => {
  const [value, setValue] = useState(saved);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pending = useRef<number>(undefined);
  useEffect(() => setValue(saved), [saved]);
  useEffect(() => () => clearTimeout(timer.current), []);
  /** Sends the last moved value now. Called on release, so a reload right after the move loses nothing. */
  const flush = (): void => {
    clearTimeout(timer.current);
    if (pending.current === undefined) return;
    onChange(pending.current);
    pending.current = undefined;
  };
  return {
    value,
    inputProps: {
      value,
      onPointerUp: flush,
      onKeyUp: flush,
      onChange: (event: ChangeEvent<HTMLInputElement>) => {
        const next = Number(event.target.value);
        setValue(next);
        pending.current = next;
        clearTimeout(timer.current);
        timer.current = setTimeout(flush, VOLUME_DEBOUNCE_MS);
      },
    },
  };
};

/**
 * A slider with its label and value.
 * @param props - The saved value, the limits and the save function.
 * @returns the control.
 */
export const RangeControl = ({
  id,
  label,
  min,
  max,
  unit = '',
  saved,
  disabled = false,
  onChange,
}: RangeControlProps): ReactNode => {
  const { value, inputProps } = useSlider(saved, onChange);
  return (
    <div className={styles.field}>
      <div className={styles.fieldHead}>
        <label htmlFor={id} className={styles.label}>
          {label}
        </label>
        <span className={styles.value} data-testid={`${id}-value`}>
          {value}
          {unit}
        </span>
      </div>
      <input id={id} type="range" min={min} max={max} data-testid={id} disabled={disabled} {...inputProps} />
    </div>
  );
};

/**
 * The speaker part of the settings: the picker, the volume and Test. Also in the game settings, without Test (it would
 * stop the song of the turn).
 * @param props - Status and actions of `useMusic`; no `test`, no Test button.
 * @returns the controls.
 */
export const SpeakerControls = ({
  status,
  pickSpeaker,
  setVolume,
  setGuessVolume,
  test,
}: { status: MusicStatus } & Pick<ReturnType<typeof useMusic>, 'pickSpeaker' | 'setVolume' | 'setGuessVolume'> &
  Partial<Pick<ReturnType<typeof useMusic>, 'test'>>): ReactNode => {
  const [testing, setTesting] = useState(false);
  // A picked speaker that Spotify no longer lists stays visible, so the host sees what is wrong
  const choice = status.speaker;
  const listed = status.devices.some((device) => device.id === choice?.id);
  const noVolume = status.devices.some((device) => device.id === choice?.id && !device.supportsVolume);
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
              {device.restricted ? ` (${t.speakerLocked})` : !device.supportsVolume ? ` (${t.speakerNoVolume})` : ''}
            </option>
          ))}
        </select>
      </div>
      <RangeControl
        id="volume"
        label={t.volumeLabel}
        min={0}
        max={VOLUME_MAX}
        unit="%"
        saved={status.volume}
        disabled={noVolume}
        onChange={(percent) => void setVolume(percent)}
      />
      <RangeControl
        id="guess-volume"
        label={t.guessVolumeLabel}
        min={0}
        max={VOLUME_MAX}
        unit="%"
        saved={status.guessVolume}
        disabled={noVolume}
        onChange={(percent) => void setGuessVolume(percent)}
      />
      {test && (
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
      )}
    </>
  );
};

/**
 * Reads the one-shot `?spotify=<reason>` the login callback adds to `/admin`, and removes it from the address,
 * so a reload does not show the same message again.
 * @returns the reason, if the address had a known one.
 */
const takeLoginProblem = (): LoginProblem | undefined => {
  const url = new URL(window.location.href);
  const reason = LOGIN_PROBLEMS.find((code) => code === url.searchParams.get(LOGIN_PARAM));
  if (!url.searchParams.has(LOGIN_PARAM)) return undefined;
  url.searchParams.delete(LOGIN_PARAM);
  window.history.replaceState(null, '', url);
  return reason;
};

/**
 * The settings aside of the host lobby (docs/mockups/Host-Lobby.dc.html). Decks, the Spotify part, "Ustawienia" and
 * Start. The target and the year check are in the settings window.
 * @param props - The target cards and the settings the server has saved.
 * @returns the panel.
 */
export const SettingsPanel = ({ target, settings }: { target: number; settings: GameSettings }): ReactNode => {
  const { status, problem, pickSpeaker, setVolume, setGuessVolume, test } = useMusic();
  const [loginProblem] = useState(takeLoginProblem);
  const [open, setOpen] = useState(false);
  const connected = status?.connected ?? false;
  const decks = useDecks();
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
      <DeckPicker decks={decks} />
      {status && !connected && (
        <a className={styles.connect} href="/api/host/spotify/login" data-testid="spotify-connect">
          {problem === 'token-invalid' ? t.reconnectSpotify : t.connectSpotify}
        </a>
      )}
      {status && connected && (
        <SpeakerControls
          status={status}
          pickSpeaker={pickSpeaker}
          setVolume={setVolume}
          setGuessVolume={setGuessVolume}
          test={test}
        />
      )}
      {loginProblem && (
        <p className={styles.problem} role="alert" data-testid="login-problem">
          {t.loginProblems[loginProblem]}
        </p>
      )}
      {problem && (
        // "Not connected" is the normal first state, not an error
        <p
          className={problem === 'not-connected' ? styles.notice : styles.problem}
          role={problem === 'not-connected' ? 'status' : 'alert'}
          data-testid="music-problem"
        >
          {t.musicProblems[problem]}
        </p>
      )}
      <StartButton
        noDecks={decks.status?.picked.length === 0}
        target={target}
        settings={settings}
        onSettings={() => setOpen(true)}
      />
      {open && <SettingsDialog variant="lobby" settings={settings} target={target} onClose={() => setOpen(false)} />}
    </aside>
  );
};
