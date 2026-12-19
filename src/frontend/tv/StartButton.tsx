import { useRef, useState, type ReactNode } from 'react';

import type { GameSettings } from '../../shared/game';
import type { GameProblem } from '../shared/i18n';
import { postAction } from '../shared/postAction';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { DeckLoading } from './DeckLoading';
import { Intro } from './Intro';
import styles from './StartButton.module.css';
import type { Missing } from './startMissing';
import { useTvText } from './tvLang';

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
  const [starting, setStarting] = useState(false);
  const [intro, setIntro] = useState(false);
  const [problem, setProblem] = useState<GameProblem | null>(null);
  const inFlight = useRef(false);

  const startGame = (): void => {
    setIntro(false);

    if (inFlight.current) {
      return;
    }

    inFlight.current = true;
    setStarting(true);
    postAction('/api/host/game/start')
      .then(setProblem)
      .finally(() => {
        inFlight.current = false;
        setStarting(false);
      });
  };

  return (
    <div className={styles.startBox}>
      {problem && (
        <p className={styles.problem} role="alert" data-testid="start-problem">
          {t.gameErrors[problem]}
        </p>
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
      {intro && <Intro settings={settings} target={target} onClose={startGame} />}
      {starting && <DeckLoading />}
    </div>
  );
};
