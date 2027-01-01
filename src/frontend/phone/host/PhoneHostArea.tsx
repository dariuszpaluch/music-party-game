import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';

import type { PlayerView } from '../../../shared/game';
import { HostControlsContext, hostedGameOf, type HostControls } from '../../hostControls/hostControls';
import { useHostActionsFor } from '../../hostControls/useHostActions';
import type { Dictionary } from '../../shared/i18n';
import type { ActionResult } from '../../shared/useAction';
import { openVerdictOf } from '../gameScreen';
import { PhoneHostContext, type EndGame } from './phoneHost';
import styles from './PhoneHostArea.module.css';
import { PhoneHostButton } from './PhoneHostButton';
import { useIntroWindow } from './useIntroWindow';

type Phase = PlayerView['phase'];

const RESULTS_SHEET_DELAY_MS = 5_000;

const ReloadPageOlderThanServer = (): ReactNode => {
  useEffect(() => location.reload(), []);

  return null;
};

const PhoneHostWindows = lazy(() =>
  import('./PhoneHostWindows').then(
    (module) => ({ default: module.PhoneHostWindows }),
    () => ({ default: ReloadPageOlderThanServer }),
  ),
);

/**
 * Wraps the screens of a player in every phase, so the Host sheet can stay open when the phase changes. Only the phone
 * of the Phone host gets the "Host" button and loads the code of the sheet. `PhoneGame` shows the button itself.
 */
export const PhoneHostArea = ({
  t,
  view,
  playerKey,
  children,
}: {
  t: Dictionary;
  view: PlayerView;
  playerKey: string;
  children: ReactNode;
}): ReactNode => {
  const hostControls: HostControls = {
    t,
    sender: 'phoneHost',
    playerKey,
    game: view.phase === 'playing' && view.phoneHost ? hostedGameOf(view.phoneHost, view.table) : null,
  };
  const verdictActions = useHostActionsFor(hostControls);
  const introActions = useHostActionsFor(hostControls);
  const hostedPhase = view.phoneHost ? view.phase : null;
  const [openInPhases, setOpenInPhases] = useState<readonly Phase[]>([]);
  const introWindow = useIntroWindow(view, introActions, () => setOpenInPhases(['lobby']));
  const lastHostedPhase = useRef(hostedPhase);
  const resultsTimeout = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    const didGameEnd = lastHostedPhase.current === 'playing' && hostedPhase === 'ended';
    lastHostedPhase.current = hostedPhase;
    setOpenInPhases((phases) => phases.filter((phase) => phase === hostedPhase));

    if (didGameEnd) {
      resultsTimeout.current = setTimeout(() => setOpenInPhases(['ended']), RESULTS_SHEET_DELAY_MS);
    }

    return () => clearTimeout(resultsTimeout.current);
  }, [hostedPhase]);

  const openVerdict = view.phase === 'playing' ? openVerdictOf(view) : null;
  const isVerdictOpen = openVerdict !== null;
  const [isVerdictUnderSheet, setIsVerdictUnderSheet] = useState(false);

  useEffect(() => {
    if (!isVerdictOpen) {
      setIsVerdictUnderSheet(false);
    }
  }, [isVerdictOpen]);

  const openSheet = (): void => {
    clearTimeout(resultsTimeout.current);
    setOpenInPhases([view.phase]);
    setIsVerdictUnderSheet(isVerdictOpen);
    introWindow.reopen();
  };

  const closeSheet = (): void => setOpenInPhases((phases) => (phases.includes(view.phase) ? [] : phases));

  const endGameWithOpenSheet = async (endGame: EndGame): Promise<ActionResult> => {
    setOpenInPhases([view.phase, 'lobby']);
    const result = await endGame();

    if (result === 'refused') {
      setOpenInPhases((phases) => (phases.includes(view.phase) ? [view.phase] : phases));
    }

    return result;
  };

  const isSheetOpen = hostedPhase !== null && openInPhases.includes(hostedPhase);

  return (
    <PhoneHostContext.Provider value={{ verdictActions, openSheet, endGameWithOpenSheet }}>
      <HostControlsContext.Provider value={view.phoneHost && hostControls}>
        {hostedPhase && hostedPhase !== 'playing' && (
          <div className={styles.bar}>
            <PhoneHostButton />
          </div>
        )}
        {children}
        {(isSheetOpen || introWindow.content) && (
          <Suspense fallback={null}>
            <PhoneHostWindows
              sheet={isSheetOpen ? { view, isJudging: verdictActions.isJudging, onClose: closeSheet } : null}
              verdict={
                isSheetOpen && view.phase === 'playing' && !isVerdictUnderSheet
                  ? { view, verdict: openVerdict, onClose: () => setIsVerdictUnderSheet(true) }
                  : null
              }
              intro={introWindow.content && { ...introWindow, content: introWindow.content }}
            />
          </Suspense>
        )}
      </HostControlsContext.Provider>
    </PhoneHostContext.Provider>
  );
};
