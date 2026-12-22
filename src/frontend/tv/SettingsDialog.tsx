import { useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

import {
  ANSWER_MODES,
  MAX_TARGET,
  MIN_TARGET,
  SONG_START_MAX_S,
  SONG_START_STEP_S,
  CLOCK_MAX_S,
  CLOCK_MIN_S,
  CLOCK_STEP_S,
  CLOCK_SETTINGS,
  type GameSettings,
  type PublicPlayer,
  type TableView,
  type ClockSetting,
} from '../../shared/game';
import type { SongTab } from '../../shared/songs';
import type { GameProblem } from '../shared/i18n';
import { useAction } from '../shared/useAction';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { InfoHint } from '../ui/InfoHint';
import { Input } from '../ui/Input';
import { LangSwitch } from '../ui/LangSwitch';
import { Segmented } from '../ui/Segmented';
import { Select } from '../ui/Select';
import { ConfirmDialog } from './ConfirmDialog';
import { sendHostAction, type NoTurnAction } from './hostActions';
import { Modal } from './Modal';
import { PlayersDialog } from './PlayersDialog';
import styles from './SettingsDialog.module.css';
import { RangeControl, SpeakerControls } from './SettingsPanel';
import panelStyles from './SettingsPanel.module.css';
import { SongListScreen } from './SongListScreen';
import { TvLangContext, useTvText } from './tvLang';
import type { useMusic } from './useMusic';
import { YearsPanel } from './YearsPanel';

const TYPE_DEBOUNCE_MS = 400;

const validTime = (seconds: number): boolean =>
  Number.isInteger(seconds) && seconds >= CLOCK_MIN_S && seconds <= CLOCK_MAX_S;

type Change = (action: NoTurnAction) => void;

const TimeField = ({ clock, saved, change }: { clock: ClockSetting; saved: number; change: Change }): ReactNode => {
  const t = useTvText();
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
  const t = useTvText();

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

const PhoneHostField = ({
  settings,
  players,
  change,
}: {
  settings: GameSettings;
  players: PublicPlayer[];
  change: Change;
}): ReactNode => {
  const t = useTvText();

  return (
    <div className={styles.group}>
      <Select
        label={t.phoneHostLabel}
        className={panelStyles.fill}
        value={settings.phoneHost ?? ''}
        data-testid="phone-host"
        onChange={(event) => change({ name: 'settings', phoneHost: event.target.value || null })}
      >
        <option value="">{t.phoneHostNobody}</option>
        {players
          .filter(({ phone }) => phone)
          .map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
      </Select>
      <span className={styles.hint}>{t.phoneHostHint}</span>
    </div>
  );
};

const SongsLink = ({ listOpen, onOpen }: { listOpen: boolean; onOpen: () => void }): ReactNode => {
  const t = useTvText();
  const [off, setOff] = useState<number>();
  useEffect(() => {
    if (listOpen) {
      return;
    }

    fetch('/api/host/songs/switched-off-count')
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

type Music = ReturnType<typeof useMusic>;

/** `phone-host`: the window of the Phone host. It has no music, no Song list and no choice of the Phone host. */
type SettingsDialogProps = {
  settings: GameSettings;
  players: PublicPlayer[];
  table: TableView | null;
  onClose: () => void;
} & (
  | { variant: 'lobby'; target: number; music: Music }
  | { variant: 'game'; paused: boolean; music: Music }
  | { variant: 'phone-host'; send: (action: NoTurnAction) => Promise<GameProblem | null> }
);

export const SettingsDialog = (props: SettingsDialogProps): ReactNode => {
  const t = useTvText();
  const { lang, setLang } = useContext(TvLangContext);
  const { settings, onClose } = props;
  const action = useAction();
  const [changeProblem, setChangeProblem] = useState<GameProblem | null>(null);
  const problem = action.problem ?? changeProblem;
  const [confirming, setConfirming] = useState(false);
  const [managing, setManaging] = useState(false);
  const [songsTab, setSongsTab] = useState<SongTab | null>(null);
  const lobby = props.variant === 'lobby';
  const isTvWindow = props.variant !== 'phone-host';
  const send = props.variant === 'phone-host' ? props.send : sendHostAction;

  const change = useCallback<Change>(
    (settingsAction) => {
      setChangeProblem(null);
      void send(settingsAction).then(setChangeProblem);
    },
    [send],
  );

  return (
    <Modal
      title={t.settings}
      onClose={onClose}
      testId={lobby ? 'lobby-settings' : 'game-settings'}
      className={lobby ? styles.lobbyDialog : styles.gameDialog}
      titleExtra={
        <>
          {lobby && <Chip>{t.lobbySettingsBadge}</Chip>}
          {isTvWindow && <LangSwitch lang={lang} onChange={setLang} className={styles.langSwitch} />}
        </>
      }
    >
      <div className={styles.columns}>
        <div className={styles.column}>
          {props.variant !== 'phone-host' && props.music.status?.connected && (
            <SpeakerControls
              parts={lobby ? 'volumes' : 'all'}
              status={props.music.status}
              pickSpeaker={props.music.pickSpeaker}
              setRevealVolume={props.music.setRevealVolume}
              setQuietVolume={props.music.setQuietVolume}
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
            onChange={(value) => change({ name: 'settings', songStart: value })}
          />
          <AnswerModeSwitch settings={settings} change={change} />
          {isTvWindow && <PhoneHostField settings={settings} players={props.players} change={change} />}
          {isTvWindow && (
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
          )}
          {isTvWindow && <SongsLink listOpen={songsTab !== null} onOpen={() => setSongsTab('all')} />}
        </div>
        <fieldset className={styles.group} data-testid="times">
          <legend className={styles.legend}>{t.timesTitle}</legend>
          {CLOCK_SETTINGS.map((clock) => (
            <TimeField key={clock} clock={clock} saved={settings.times[clock]} change={change} />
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
              onChange={(value) => change({ name: 'target', target: value })}
            />
            <section className={styles.years} aria-labelledby="years-title">
              <div className={styles.yearsHead}>
                <h3 id="years-title" className={styles.yearsTitle}>
                  <Icon name="search" size={18} />
                  {t.yearsTitle}
                </h3>
                <InfoHint label={t.yearsHintLabel}>{t.yearsHint}</InfoHint>
              </div>
              <YearsPanel refreshKey={songsTab} onShowUnsure={() => setSongsTab('unsure')} />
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
              disabled={action.sending || props.paused}
              onClick={() => void action.run(() => sendHostAction({ name: 'replaySong' }))}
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

      {songsTab && (
        <SongListScreen
          canPreview={lobby}
          initialTab={songsTab}
          initialCollection={songsTab === 'unsure' ? 'all' : undefined}
          onClose={() => setSongsTab(null)}
        />
      )}
      {managing && <PlayersDialog players={props.players} table={props.table} onClose={() => setManaging(false)} />}
      {confirming && (
        <ConfirmDialog
          title={t.confirmEndGame}
          lead={t.confirmEndGameLead}
          busy={action.sending}
          onConfirm={() => void action.run(() => sendHostAction({ name: 'endGame' }))?.then(() => setConfirming(false))}
          onCancel={() => setConfirming(false)}
        />
      )}
    </Modal>
  );
};
