import { useState, type ReactNode } from 'react';

import type { GameSettings } from '../../../shared/game';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { ConnectSpotifyButton } from '../ConnectSpotifyButton';
import { Intro } from '../Intro';
import { useTvText } from '../tvLang';
import { useTvHostActions } from '../useTvHostActions';
import { DeckLoading } from './DeckLoading';
import styles from './StartButton.module.css';
import type { Missing } from './startMissing';

/** Plays the intro on the TV first and sends the start when it ends. */
export const StartButton = ({
  missing,
  target,
  settings,
  onSettings,
}: {
  missing: Missing[];
  target: number;
  settings: GameSettings;
  onSettings: () => void;
}): ReactNode => {
  const t = useTvText();
  const [intro, setIntro] = useState(false);
  const { actions, sending: starting, problem } = useTvHostActions();

  const endIntro = (): void => {
    setIntro(false);
    void actions.startGame();
  };

  return (
    <div className={styles.startBox}>
      {problem && (
        <div className={styles.problem} role="alert" data-testid="start-problem">
          <span>{t.gameErrors[problem]}</span>
          {problem === 'not-connected' && <ConnectSpotifyButton />}
        </div>
      )}
      <div className={styles.startRow}>
        <Button variant="secondary" size="xl" icon="settings" data-testid="settings-open" onClick={onSettings}>
          {t.settings}
        </Button>
        <Button
          variant="primary"
          size="xl"
          icon="play"
          className={styles.start}
          data-testid="start-game"
          data-led
          disabled={starting || missing.length > 0}
          onClick={() => setIntro(true)}
        >
          {starting ? t.starting : t.startGame}
        </Button>
      </div>
      {missing.length > 0 && (
        <p className={styles.missing} role="status" data-testid="start-missing">
          {t.startMissing(missing.map((item) => t.missing[item]).join(', '))}
        </p>
      )}
      <span className={styles.targetSummary} data-testid="target-summary">
        <Icon name="trophy" size={18} />
        <span>
          {t.playingTo}{' '}
          <b>
            {target} {t.cardsUnit(target)}
          </b>
        </span>
      </span>
      {intro && <Intro settings={settings} target={target} onClose={endIntro} />}
      {starting && <DeckLoading />}
    </div>
  );
};
