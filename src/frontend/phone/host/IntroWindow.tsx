import type { ReactNode } from 'react';

import { useHostControls } from '../../hostControls/hostControls';
import { Button } from '../../ui/Button';
import { InfoScreen } from '../InfoScreen';
import styles from './IntroWindow.module.css';
import { RefusalWindow } from './RefusalWindow';
import type { IntroWindowContent, IntroWindowState } from './useIntroWindow';
import { WindowAboveSheet } from './WindowAboveSheet';

/** Skips the Intro of the TV or goes back to the Lobby, and says why the game did not start. */
export const IntroWindow = ({
  content,
  isSending,
  startGame,
  goBackToLobby,
  close,
}: Omit<IntroWindowState, 'content' | 'reopen'> & { content: IntroWindowContent }): ReactNode => {
  const { t } = useHostControls();

  if (content.kind === 'refused') {
    return <RefusalWindow problem={content.problem} onClose={close} />;
  }

  const { introId, problem } = content;

  return (
    <WindowAboveSheet key={introId} label={t.introOnTv} onClose={close}>
      <InfoScreen title={t.introOnTv} sub={t.introOnTvLead}>
        <div className={styles.buttons}>
          <Button
            variant="primary"
            size="xl"
            full
            disabled={isSending}
            data-testid="intro-go"
            onClick={() => startGame(introId)}
          >
            {t.introGo}
          </Button>
          <Button
            size="xl"
            full
            disabled={isSending}
            data-testid="intro-back-to-lobby"
            onClick={() => goBackToLobby(introId)}
          >
            {t.introBackToLobby}
          </Button>
        </div>
        {problem && (
          <p className={styles.problem} role="alert">
            {t.gameErrors[problem]}
          </p>
        )}
      </InfoScreen>
    </WindowAboveSheet>
  );
};
