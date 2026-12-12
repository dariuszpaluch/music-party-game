import { useRef, useState, type ReactNode } from 'react';

import type { GameSettings } from '../../shared/game';
import { DICTIONARY, type GameProblem } from '../shared/i18n';
import { postAction } from '../shared/postAction';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Intro } from './Intro';
import styles from './StartButton.module.css';
import type { Missing } from './startMissing';

const t = DICTIONARY.pl;

/**
 * "Ustawienia" and "Start gry" at the bottom of the lobby panel, with "Gramy do N kart" under them. "Start gry" first
 * plays the intro on the TV and sends the start when it ends ("Pomiń" or "Zaczynamy"): the first song and the clock of
 * the first turn start only after the guests have seen the rules. With something missing Start is off and the list
 * says what ("Brakuje: ..."). The server checks players, Spotify, speaker and deck again; a refusal shows its reason.
 * On success the live view switches the screen to the game.
 * @param props - `missing`: what blocks the start (empty when it can start). `target` and `settings`: the saved
 * target cards and game settings (the intro texts use them). `onSettings`: opens the settings window.
 * @returns the buttons and their message.
 */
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
  const [starting, setStarting] = useState(false);
  const [intro, setIntro] = useState(false);
  const [problem, setProblem] = useState<GameProblem | null>(null);
  const inFlight = useRef(false);
  const startGame = (): void => {
    setIntro(false);
    // `starting` lags a render behind: two taps in one tick would both pass it
    if (inFlight.current) return;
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
    </div>
  );
};
