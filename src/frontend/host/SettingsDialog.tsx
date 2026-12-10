import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import {
  ANSWER_MODES,
  MAX_TARGET,
  MIN_TARGET,
  TIMER_MAX_S,
  TIMER_MIN_S,
  TIMER_STEP_S,
  TIMERS,
  type GameSettings,
  type Timer,
} from '../../shared/game';
import { DICTIONARY, type GameProblem } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import { postAction } from '../shared/postAction';
import { ConfirmDialog } from './ConfirmDialog';
import { Modal } from './Modal';
import styles from './SettingsDialog.module.css';
import { RangeControl, SpeakerControls } from './SettingsPanel';
import panelStyles from './SettingsPanel.module.css';
import { SongsScreen } from './SongsScreen';
import type { useMusic } from './useMusic';
import { YearsPanel } from './YearsPanel';

const t = DICTIONARY.pl;
/** A typed time is saved this long after the last key, not on every digit. */
const TYPE_DEBOUNCE_MS = 400;
const SETTINGS_URL = '/api/host/game/settings';

/**
 * Whether a typed time is one the server takes.
 * @param seconds - The typed number.
 */
const validTime = (seconds: number): boolean =>
  Number.isInteger(seconds) && seconds >= TIMER_MIN_S && seconds <= TIMER_MAX_S;

/**
 * One clock of the "Czasy" group: a number field in seconds. A valid value is saved a moment after the last key (and
 * when the field or the dialog closes); an invalid one goes back to the saved value when the field loses focus.
 * @param props - The clock and its saved time.
 * @returns the row.
 */
const TimeField = ({ timer, saved }: { timer: Timer; saved: number }): ReactNode => {
  const [text, setText] = useState(String(saved));
  const timeout = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pending = useRef<number>(undefined);
  useEffect(() => setText(String(saved)), [saved]);
  /** Sends the waiting value now. */
  const flush = useCallback((): void => {
    clearTimeout(timeout.current);
    if (pending.current === undefined) return;
    void postAction(SETTINGS_URL, { times: { [timer]: pending.current } });
    pending.current = undefined;
  }, [timer]);
  // Closing the dialog right after typing must not lose the value
  useEffect(() => flush, [flush]);
  const id = `time-${timer}`;
  const { label, hint } = t.times[timer];
  const valid = validTime(Number(text));
  return (
    <div className={styles.timeRow}>
      <label htmlFor={id} className={styles.timeLabel}>
        {label}
        <span className={styles.hint}>{hint}</span>
      </label>
      <span className={styles.timeValue}>
        <input
          id={id}
          className={styles.timeInput}
          type="number"
          inputMode="numeric"
          min={TIMER_MIN_S}
          max={TIMER_MAX_S}
          step={TIMER_STEP_S}
          value={text}
          aria-invalid={!valid}
          data-testid={id}
          onChange={(event) => {
            const next = event.target.value;
            setText(next);
            clearTimeout(timeout.current);
            pending.current = validTime(Number(next)) && Number(next) !== saved ? Number(next) : undefined;
            if (pending.current !== undefined) timeout.current = setTimeout(flush, TYPE_DEBOUNCE_MS);
          }}
          onBlur={() => {
            flush();
            if (!valid) setText(String(saved));
          }}
        />
        {t.timesUnit}
      </span>
    </div>
  );
};

/**
 * "Tytuł na telefonie": the answer mode a player starts with (the player can switch it in the turn).
 * @param props - The saved mode and the title time for the hint.
 * @returns the switch.
 */
const AnswerModeSwitch = ({ settings }: { settings: GameSettings }): ReactNode => (
  <fieldset className={styles.group}>
    <legend className={styles.legend}>{t.answerModeTitle}</legend>
    <div className={styles.modes}>
      {ANSWER_MODES.map((mode) => (
        <button
          key={mode}
          type="button"
          className={styles.mode}
          aria-pressed={settings.answerMode === mode}
          data-testid={`answer-mode-${mode}`}
          onClick={() => void postAction(SETTINGS_URL, { answerMode: mode })}
        >
          <Icon name={mode === 'type' ? 'keyboard' : 'mic'} size={18} />
          {t.answerModes[mode]}
        </button>
      ))}
    </div>
    <span className={styles.hint}>{t.answerModeHint(settings.times.title)}</span>
  </fieldset>
);

/**
 * "Lista piosenek · N wyłączone": opens the song list. The count is read again when the list closes.
 * @param props - `canPreview`: whether the list may play previews (not in a running game).
 * @returns the button and, when open, the list.
 */
const SongsLink = ({ canPreview }: { canPreview: boolean }): ReactNode => {
  const [open, setOpen] = useState(false);
  const [off, setOff] = useState<number>();
  useEffect(() => {
    if (open) return;
    fetch('/api/host/songs/disabled-count')
      .then((res) =>
        res.ok ? (res.json() as Promise<{ count: number }>) : Promise.reject(new Error(String(res.status))),
      )
      .then(({ count }) => setOff(count))
      .catch(() => setOff(undefined));
  }, [open]);
  return (
    <>
      <button type="button" className={styles.songsLink} data-testid="songs-open" onClick={() => setOpen(true)}>
        <Icon name="music" size={18} />
        {t.songsLink}
        {off !== undefined && <span className={styles.songsCount}>{t.songsLinkOff(off)}</span>}
        <Icon name="chevron-right" size={18} />
      </button>
      {open && <SongsScreen canPreview={canPreview} onClose={() => setOpen(false)} />}
    </>
  );
};

type SettingsDialogProps = { settings: GameSettings; music: ReturnType<typeof useMusic>; onClose: () => void } & (
  | { variant: 'lobby'; target: number }
  | { variant: 'game'; paused: boolean }
);

/**
 * The host's settings window (docs/mockups/Host-Settings.dc.html). Both variants have the times and the answer mode.
 * In the lobby (Host-Settings-Lobby) it also has the target and the year check; in the game it has the speaker, the
 * song from the start and ending the game. The speaker picker of the lobby is in its side panel, next to Spotify, so
 * the lobby window has only the volumes; the game window has the picker too.
 * @param props - The saved settings, the music state, what closes the window, and the lobby target or the game's pause.
 * @returns the dialog.
 */
export const SettingsDialog = (props: SettingsDialogProps): ReactNode => {
  const { settings, onClose } = props;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<GameProblem | null>(null);
  const [confirming, setConfirming] = useState(false);
  const lobby = props.variant === 'lobby';

  const send = (action: 'replay' | 'restart'): Promise<GameProblem | null> => {
    setBusy(true);
    return postAction(`/api/host/game/${action}`)
      .then((refused) => {
        setProblem(refused);
        return refused;
      })
      .finally(() => setBusy(false));
  };

  return (
    <Modal
      title={t.settings}
      onClose={onClose}
      testId={lobby ? 'lobby-settings' : 'game-settings'}
      className={lobby ? styles.lobbyDialog : styles.gameDialog}
    >
      {lobby && <span className={styles.badge}>{t.lobbySettingsBadge}</span>}
      <div className={styles.columns}>
        <div className={styles.column}>
          {props.music.status?.connected && (
            <SpeakerControls
              parts={lobby ? 'volumes' : 'all'}
              status={props.music.status}
              pickSpeaker={props.music.pickSpeaker}
              setVolume={props.music.setVolume}
              setGuessVolume={props.music.setGuessVolume}
            />
          )}
          <AnswerModeSwitch settings={settings} />
          <SongsLink canPreview={lobby} />
        </div>
        <fieldset className={styles.group} data-testid="times">
          <legend className={styles.legend}>{t.timesTitle}</legend>
          {TIMERS.map((timer) => (
            <TimeField key={timer} timer={timer} saved={settings.times[timer]} />
          ))}
          <span className={styles.hint}>{t.timesNote}</span>
        </fieldset>
        {props.variant === 'lobby' && (
          <div className={styles.column}>
            <RangeControl
              id="target"
              label={t.targetLabel}
              min={MIN_TARGET}
              max={MAX_TARGET}
              unit={` ${t.cardsUnit(props.target)}`}
              saved={props.target}
              onChange={(value) => void postAction('/api/host/game/target', { target: value })}
            />
            <section className={styles.years} aria-labelledby="years-title">
              <h3 id="years-title" className={styles.yearsTitle}>
                <Icon name="search" size={18} />
                {t.yearsTitle}
              </h3>
              <YearsPanel />
            </section>
          </div>
        )}
      </div>
      {props.variant === 'game' && props.music.problem && (
        <p className={panelStyles.problem} role="alert" data-testid="music-problem">
          {t.musicProblems[props.music.problem]}
        </p>
      )}
      {problem && (
        <p className={panelStyles.problem} role="alert" data-testid="game-settings-problem">
          {t.gameErrors[problem]}
        </p>
      )}
      <div className={styles.footer}>
        {props.variant === 'game' && (
          <>
            <button
              type="button"
              className={styles.ghost}
              data-testid="replay-song"
              disabled={busy || props.paused}
              onClick={() => void send('replay')}
            >
              <Icon name="rotate-ccw" size={18} />
              {t.replaySong}
            </button>
            <button type="button" className={styles.ghost} data-testid="end-game" onClick={() => setConfirming(true)}>
              <Icon name="x" size={18} />
              {t.endGame}
            </button>
          </>
        )}
        <button type="button" className={styles.close} data-testid="settings-close" onClick={onClose}>
          {lobby ? t.lobbySettingsClose : t.gameSettingsClose}
        </button>
      </div>

      {confirming && (
        <ConfirmDialog
          title={t.confirmEndGame}
          lead={t.confirmEndGameLead}
          busy={busy}
          // The lobby replaces this screen, so the dialog closes with it; a refusal shows in the settings
          onConfirm={() => void send('restart').then(() => setConfirming(false))}
          onCancel={() => setConfirming(false)}
        />
      )}
    </Modal>
  );
};
