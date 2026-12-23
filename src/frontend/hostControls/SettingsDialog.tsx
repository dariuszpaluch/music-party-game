import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import {
  ANSWER_MODES,
  SONG_START_MAX_S,
  SONG_START_STEP_S,
  CLOCK_MAX_S,
  CLOCK_MIN_S,
  CLOCK_STEP_S,
  CLOCK_SETTINGS,
  type GameSettings,
  type ClockSetting,
} from '../../shared/game';
import type { GameProblem } from '../shared/i18n';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { RangeControl } from '../ui/RangeControl';
import { Segmented } from '../ui/Segmented';
import type { PhoneHostAction } from './hostActions';
import { useHostControls } from './hostControls';
import styles from './SettingsDialog.module.css';

const TYPE_DEBOUNCE_MS = 400;

const validTime = (seconds: number): boolean =>
  Number.isInteger(seconds) && seconds >= CLOCK_MIN_S && seconds <= CLOCK_MAX_S;

type Change = (action: Extract<PhoneHostAction, { name: 'settings' }>) => void;
/** Sends a change and shows its refusal in the window. */
export type SendChange = (send: () => Promise<GameProblem | null>) => void;

const TimeField = ({ clock, saved, change }: { clock: ClockSetting; saved: number; change: Change }): ReactNode => {
  const { t } = useHostControls();
  const [text, setText] = useState(String(saved));
  const timeout = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pending = useRef<number>(undefined);
  useEffect(() => setText(String(saved)), [saved]);
  const flush = useCallback((): void => {
    clearTimeout(timeout.current);

    if (pending.current === undefined) {
      return;
    }

    change({ name: 'settings', times: { [clock]: pending.current } });
    pending.current = undefined;
  }, [clock, change]);
  useEffect(() => flush, [flush]);
  const id = `time-${clock}`;
  const { label, hint } = t.times[clock];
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
          min={CLOCK_MIN_S}
          max={CLOCK_MAX_S}
          step={CLOCK_STEP_S}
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

const AnswerModeSwitch = ({ settings, change }: { settings: GameSettings; change: Change }): ReactNode => {
  const { t } = useHostControls();

  return (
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
        onChange={(answerMode) => change({ name: 'settings', answerMode })}
      />
      <span className={styles.hint}>
        {t.answerModeHint(settings.times[settings.answerMode === 'voice' ? 'answerVoice' : 'answerType'])}
      </span>
    </fieldset>
  );
};

/** What only the TV has in the window: the Phone host gets no music, no Song list and no choice of the Phone host. */
type TvParts = {
  variant: 'lobby' | 'game';
  titleExtra: ReactNode;
  speaker: ReactNode;
  fields: (sendChange: SendChange) => ReactNode;
  lobbyColumn: (sendChange: SendChange) => ReactNode;
  musicProblem: ReactNode;
  /** Comes before the refusal of a change. */
  problem: GameProblem | null;
  buttons: ReactNode;
  /** The windows that open over this one. */
  windows: ReactNode;
};

/** `tv`: undefined in the window of the Phone host. */
export const SettingsDialog = ({
  settings,
  onClose,
  tv,
}: {
  settings: GameSettings;
  onClose: () => void;
  tv?: TvParts;
}): ReactNode => {
  const { t, sender } = useHostControls();
  const [changeProblem, setChangeProblem] = useState<GameProblem | null>(null);
  const problem = tv?.problem ?? changeProblem;
  const lobby = tv?.variant === 'lobby';

  const sendChange = useCallback<SendChange>((send) => {
    setChangeProblem(null);
    void send().then(setChangeProblem);
  }, []);
  const change = useCallback<Change>((action) => sendChange(() => sender.send(action)), [sendChange, sender]);

  return (
    <Modal
      title={t.settings}
      onClose={onClose}
      testId={lobby ? 'lobby-settings' : 'game-settings'}
      className={lobby ? styles.lobbyDialog : styles.gameDialog}
      titleExtra={tv?.titleExtra}
    >
      <div className={styles.columns}>
        <div className={styles.column}>
          {tv?.speaker}
          <RangeControl
            id="song-start"
            label={t.songStartLabel}
            min={0}
            max={SONG_START_MAX_S}
            step={SONG_START_STEP_S}
            unit={` ${t.timesUnit}`}
            saved={settings.songStart}
            onChange={(value) => change({ name: 'settings', songStart: value })}
          />
          <AnswerModeSwitch settings={settings} change={change} />
          {tv?.fields(sendChange)}
        </div>
        <fieldset className={styles.group} data-testid="times">
          <legend className={styles.legend}>{t.timesTitle}</legend>
          {CLOCK_SETTINGS.map((clock) => (
            <TimeField key={clock} clock={clock} saved={settings.times[clock]} change={change} />
          ))}
          <span className={styles.hint}>{t.timesNote}</span>
        </fieldset>
        {tv?.lobbyColumn(sendChange)}
      </div>
      {tv?.musicProblem}
      {problem && (
        <p className={styles.problem} role="alert" data-testid="game-settings-problem">
          {t.gameErrors[problem]}
        </p>
      )}
      <div className={styles.footer}>
        {tv?.buttons}
        <Button variant="primary" className={styles.close} data-testid="settings-close" onClick={onClose}>
          {lobby ? t.lobbySettingsClose : t.gameSettingsClose}
        </Button>
      </div>
      {tv?.windows}
    </Modal>
  );
};
