import type { ReactNode } from 'react';

import { useHostControls } from '../../hostControls/hostControls';
import { Button } from '../../ui/Button';
import { InfoScreen } from '../InfoScreen';
import styles from './IntroWindow.module.css';
import { usePhoneHost } from './phoneHost';
import { RefusalWindow } from './RefusalWindow';
import type { IntroWindowContent } from './useIntroWindow';
import { WindowAboveSheet } from './WindowAboveSheet';

/** Skips the Intro of the TV or goes back to the Lobby, and says why the game did not start. */
export const IntroWindow = ({ content, onClose }: { content: IntroWindowContent; onClose: () => void }): ReactNode => {
  const { t } = useHostControls();
  const { introActions, openSheet } = usePhoneHost();
  const { actions, sending } = introActions;

  if (content.kind === 'refused') {
    return <RefusalWindow problem={content.problem} onClose={onClose} />;
  }

  const { introId, problem } = content;

  const goBackToLobby = (): void =>
    void actions.stopIntro({ introId }).then((result) => {
      if (result === 'accepted') {
        openSheet();
      }
    });

  return (
    <WindowAboveSheet key={introId} label={t.introOnTv} onClose={onClose}>
      <InfoScreen title={t.introOnTv} sub={t.introOnTvLead}>
        <div className={styles.buttons}>
          <Button
            variant="primary"
            size="xl"
            full
            disabled={sending}
            data-testid="intro-go"
            onClick={() => void actions.startGame({ introId })}
          >
            {t.introGo}
          </Button>
          <Button size="xl" full disabled={sending} data-testid="intro-back-to-lobby" onClick={goBackToLobby}>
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
