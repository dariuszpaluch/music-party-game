import type { ReactNode } from 'react';

import type { GameError, GameSettings } from '../../../shared/game';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { ConnectSpotifyButton } from '../ConnectSpotifyButton';
import { Intro } from '../Intro';
import { useTvText } from '../tvLang';
import { useTvHostActions } from '../useTvHostActions';
import { DeckLoading } from './DeckLoading';
import styles from './StartButton.module.css';
import type { Missing } from './startMissing';

const ANOTHER_SCREEN_WAS_FASTER: readonly GameError[] = ['already-started', 'intro-over'];

/** Starts the Intro and plays it while it runs. The game starts when it ends. */
export const StartButton = ({
  missing,
  target,
  settings,
  introId,
  onSettings,
}: {
  missing: Missing[];
  target: number;
  settings: GameSettings;
  introId: string | null;
  onSettings: () => void;
}): ReactNode => {
  const t = useTvText();
  const introStart = useTvHostActions();
  const { actions, sending: starting, problem: gameRefusal, clearProblem } = useTvHostActions();
  const refusal = gameRefusal ?? introStart.problem;
  const problem = ANOTHER_SCREEN_WAS_FASTER.some((code) => code === refusal) ? null : refusal;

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
          disabled={introStart.sending || missing.length > 0}
          onClick={() => {
            clearProblem();
            void introStart.actions.startIntro();
          }}
        >
          {introStart.sending ? t.starting : t.startGame}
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
      {introId !== null && (
        <>
          <Intro key={introId} settings={settings} target={target} onEnd={() => void actions.startGame({ introId })}>
            <Button
              variant="secondary"
              data-testid="intro-back-to-lobby"
              onClick={() => void actions.stopIntro({ introId })}
            >
              {t.introBackToLobby}
            </Button>
            <Button
              variant="primary"
              iconRight="chevron-right"
              data-testid="intro-go"
              onClick={() => void actions.startGame({ introId })}
            >
              {t.introGo}
            </Button>
          </Intro>
          {starting && <DeckLoading />}
        </>
      )}
    </div>
  );
};
