import { useCallback, useState, type ReactNode } from 'react';

import { SONG_START_MAX_S, SONG_START_STEP_S, CLOCK_SETTINGS, type GameSettings } from '../../../shared/game';
import type { GameProblem } from '../../shared/i18n';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import { RangeControl } from '../../ui/RangeControl';
import { useHostControls } from '../hostControls';
import { AnswerModeSwitch } from './AnswerModeSwitch';
import type { Change } from './change';
import styles from './SettingsDialog.module.css';
import { TimeField } from './TimeField';

/** Sends a change and shows its refusal in the window. */
export type SendChange = (send: () => Promise<GameProblem | null>) => void;

type TvParts = {
  variant: 'lobby' | 'game';
  titleExtra: ReactNode;
  speaker: ReactNode;
  fields: (sendChange: SendChange) => ReactNode;
  lobbyColumn: (sendChange: SendChange) => ReactNode;
  musicProblem: ReactNode;
  problem: GameProblem | null;
  buttons: ReactNode;
  windows: ReactNode;
};

/** `tv`: undefined in the window of the Phone host. Its `problem` hides the refusal of a change. */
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
