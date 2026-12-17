import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import {
  ANSWER_MODES,
  MAX_TARGET,
  MIN_TARGET,
  SONG_START_MAX_S,
  SONG_START_STEP_S,
  TIMER_MAX_S,
  TIMER_MIN_S,
  TIMER_STEP_S,
  TIMERS,
  type GameSettings,
  type PublicPlayer,
  type TableView,
  type Timer,
} from '../../shared/game';
import type { SongTab } from '../../shared/songs';
import { DICTIONARY, type GameProblem } from '../shared/i18n';
import { postAction } from '../shared/postAction';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { Input } from '../ui/Input';
import { Segmented } from '../ui/Segmented';
import { ConfirmDialog } from './ConfirmDialog';
import { Modal } from './Modal';
import { PlayersDialog } from './PlayersDialog';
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

const validTime = (seconds: number): boolean =>
  Number.isInteger(seconds) && seconds >= TIMER_MIN_S && seconds <= TIMER_MAX_S;

/** A valid value is saved a moment after the last key and when the field or the dialog closes; an invalid one goes back to the saved value on blur. */
const TimeField = ({ timer, saved }: { timer: Timer; saved: number }): ReactNode => {
  const [text, setText] = useState(String(saved));
  const timeout = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pending = useRef<number>(undefined);
  useEffect(() => setText(String(saved)), [saved]);
  const flush = useCallback((): void => {
    clearTimeout(timeout.current);

    if (pending.current === undefined) {
      return;
    }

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
        <Input
          id={id}
          className={styles.timeInput}
          size="sm"
          tone="panel"
          type="number"
          min={TIMER_MIN_S}
          max={TIMER_MAX_S}
          step={TIMER_STEP_S}
          value={text}
          warn={!valid}
          data-testid={id}
          onChange={(event) => {
            const next = event.target.value;
            setText(next);
            clearTimeout(timeout.current);
            pending.current = validTime(Number(next)) && Number(next) !== saved ? Number(next) : undefined;

            if (pending.current !== undefined) {
              timeout.current = setTimeout(flush, TYPE_DEBOUNCE_MS);
            }
          }}
          onBlur={() => {
            flush();

            if (!valid) {
              setText(String(saved));
            }
          }}
        />
        {t.timesUnit}
      </span>
    </div>
  );
};

const AnswerModeSwitch = ({ settings }: { settings: GameSettings }): ReactNode => (
  <fieldset className={styles.group}>
    <legend className={styles.legend}>{t.answerModeTitle}</legend>
    <Segmented
      aria-label={t.answerModeTitle}
      shape="rounded"
      size="lg"
      full
      track="raised"
      options={ANSWER_MODES.map((mode) => ({
        value: mode,
        label: t.answerModes[mode],
        icon: mode === 'type' ? 'keyboard' : 'mic',
      }))}
      value={settings.answerMode}
      onChange={(answerMode) => void postAction(SETTINGS_URL, { answerMode })}
    />
    <span className={styles.hint}>
      {t.answerModeHint(settings.times[settings.answerMode === 'voice' ? 'titleVoice' : 'titleType'])}
    </span>
  </fieldset>
);

const SongsLink = ({ listOpen, onOpen }: { listOpen: boolean; onOpen: () => void }): ReactNode => {
  const [off, setOff] = useState<number>();
  useEffect(() => {
    if (listOpen) {
      return;
    }

    fetch('/api/host/songs/disabled-count')
      .then((res) =>
        res.ok ? (res.json() as Promise<{ count: number }>) : Promise.reject(new Error(String(res.status))),
      )
      .then(({ count }) => setOff(count))
      .catch(() => setOff(undefined));
  }, [listOpen]);

  return (
    <Button
      variant="tonal"
      size="lg"
      icon="music"
      meta={off === undefined ? undefined : t.songsLinkOff(off)}
      iconRight="chevron-right"
      full
      data-testid="songs-open"
      onClick={onOpen}
    >
      {t.songsLink}
    </Button>
  );
};

type SettingsDialogProps = {
  settings: GameSettings;
  music: ReturnType<typeof useMusic>;
  players: PublicPlayer[];
  table: TableView | null;
  onClose: () => void;
} & ({ variant: 'lobby'; target: number } | { variant: 'game'; paused: boolean });

/** The speaker picker of the lobby is in its side panel, next to Spotify, so the lobby window has only the volumes; the game window has the picker too. */
export const SettingsDialog = (props: SettingsDialogProps): ReactNode => {
  const { settings, onClose } = props;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<GameProblem | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [managing, setManaging] = useState(false);
  const [songsTab, setSongsTab] = useState<SongTab | null>(null);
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
      titleExtra={lobby && <Chip>{t.lobbySettingsBadge}</Chip>}
    >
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
          <RangeControl
            id="song-start"
            label={t.songStartLabel}
            min={0}
            max={SONG_START_MAX_S}
            step={SONG_START_STEP_S}
            unit={` ${t.timesUnit}`}
            saved={settings.songStart}
            onChange={(value) => void postAction(SETTINGS_URL, { songStart: value })}
          />
          <AnswerModeSwitch settings={settings} />
          <Button
            variant="tonal"
            size="lg"
            icon="users"
            meta={t.playersMeta(props.players.length)}
            iconRight="chevron-right"
            full
            data-testid="settings-players"
            onClick={() => setManaging(true)}
          >
            {t.playersButton}
          </Button>
          <SongsLink listOpen={songsTab !== null} onOpen={() => setSongsTab('all')} />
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
              ticks
              saved={props.target}
              onChange={(value) => void postAction('/api/host/game/target', { target: value })}
            />
            <section className={styles.years} aria-labelledby="years-title">
              <h3 id="years-title" className={styles.yearsTitle}>
                <Icon name="search" size={18} />
                {t.yearsTitle}
              </h3>
              <YearsPanel onShowUnsure={() => setSongsTab('unsure')} />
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
            <Button
              variant="secondary"
              icon="rotate-ccw"
              data-testid="replay-song"
              disabled={busy || props.paused}
              onClick={() => void send('replay')}
            >
              {t.replaySong}
            </Button>
            <Button variant="danger" outline icon="x" data-testid="end-game" onClick={() => setConfirming(true)}>
              {t.endGame}
            </Button>
          </>
        )}
        <Button variant="primary" className={styles.close} data-testid="settings-close" onClick={onClose}>
          {lobby ? t.lobbySettingsClose : t.gameSettingsClose}
        </Button>
      </div>

      {songsTab && <SongsScreen canPreview={lobby} initialTab={songsTab} onClose={() => setSongsTab(null)} />}
      {managing && <PlayersDialog players={props.players} table={props.table} onClose={() => setManaging(false)} />}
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
