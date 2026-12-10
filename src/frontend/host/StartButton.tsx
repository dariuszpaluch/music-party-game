import { useRef, useState, type ReactNode } from 'react';

import { DICTIONARY, type GameProblem } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import { postAction } from '../shared/postAction';
import styles from './SettingsPanel.module.css';

const t = DICTIONARY.pl;

/**
 * "Ustawienia" and "Start gry" at the bottom of the lobby panel, with "Gramy do N kart" under them. The server checks
 * players, Spotify, speaker and deck; a refusal shows its reason. On success the live view switches the screen to the
 * game.
 * @param props - `noDecks`: no edition is picked, so Start is off with a hint. `target`: the saved target cards.
 * `onSettings`: opens the settings window.
 * @returns the buttons and their message.
 */
export const StartButton = ({
  noDecks,
  target,
  onSettings,
}: {
  noDecks: boolean;
  target: number;
  onSettings: () => void;
}): ReactNode => {
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<GameProblem | null>(null);
  const inFlight = useRef(false);
  const startGame = (): void => {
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
      {noDecks && (
        <p className={styles.notice} role="status" data-testid="start-no-decks">
          {t.startNoDecks}
        </p>
      )}
      {problem && (
        <p className={styles.problem} role="alert" data-testid="start-problem">
          {t.gameErrors[problem]}
        </p>
      )}
      <div className={styles.startRow}>
        <button type="button" className={styles.settingsButton} data-testid="settings-open" onClick={onSettings}>
          <Icon name="settings" size={20} />
          {t.settings}
        </button>
        <button
          type="button"
          className={styles.start}
          data-testid="start-game"
          disabled={starting || noDecks}
          onClick={startGame}
        >
          <Icon name="play" size={20} />
          {starting ? t.starting : t.startGame}
        </button>
      </div>
      <span className={styles.targetSummary} data-testid="target-summary">
        <Icon name="trophy" size={18} />
        <span>
          {t.playingTo}{' '}
          <b>
            {target} {t.cardsUnit(target)}
          </b>
        </span>
      </span>
    </div>
  );
};
