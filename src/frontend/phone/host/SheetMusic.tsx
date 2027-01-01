import type { ReactNode } from 'react';

import type { HostDataVersions } from '../../../shared/game';
import { isLoginLost } from '../../../shared/music';
import { useHostControls } from '../../hostControls/hostControls';
import { SpeakerControls } from '../../hostControls/music/SpeakerControls';
import { useMusic } from '../../hostControls/music/useMusic';
import styles from './PhoneHostSheet.module.css';

/** The Speaker and the two volumes. The login to Spotify is only on the TV. */
export const SheetMusic = ({ version }: { version: HostDataVersions['music'] }): ReactNode => {
  const { t } = useHostControls();
  const { status, problem, actionProblem, pickSpeaker, setRevealVolume, setQuietVolume } = useMusic(version);
  const shownProblem = status?.isSpotifyNeeded === false ? actionProblem : problem;

  return (
    <section className={styles.music} aria-label={t.hostSheetMusic} data-testid="host-sheet-music">
      {status?.isSpotifyNeeded && !status.connected && (
        <p className={styles.connectSpotify} role="status" data-testid="host-sheet-connect-spotify">
          {t.connectSpotifyOnTv}
        </p>
      )}
      {status && (
        <SpeakerControls
          status={status}
          parts={status.connected ? 'all' : 'volumes'}
          pickSpeaker={pickSpeaker}
          setRevealVolume={setRevealVolume}
          setQuietVolume={setQuietVolume}
        />
      )}
      {shownProblem && !isLoginLost(shownProblem) && (
        <p className={styles.problem} role="alert" data-testid="host-sheet-music-problem">
          {t.musicProblems[shownProblem]}
        </p>
      )}
    </section>
  );
};
