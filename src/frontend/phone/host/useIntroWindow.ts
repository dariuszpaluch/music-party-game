import { useEffect, useState } from 'react';

import type { PlayerView } from '../../../shared/game';
import { startProblemOf } from '../../hostControls/start/startProblem';
import type { HostActionGroup } from '../../hostControls/useHostActions';
import type { GameProblem } from '../../shared/i18n';

/** `refused`: the Intro is gone, because the game could not start. */
export type IntroWindowContent =
  | { kind: 'intro'; introId: string; problem: GameProblem | null }
  | { kind: 'refused'; problem: GameProblem };

const contentOf = (introId: string | null, refusal: GameProblem | null): IntroWindowContent | null => {
  if (introId !== null) {
    return { kind: 'intro', introId, problem: refusal === 'intro-over' ? null : refusal };
  }

  const problem = refusal === 'failed' || refusal === 'not-phone-host' ? null : startProblemOf(refusal);

  return problem && { kind: 'refused', problem };
};

/**
 * What the Intro window of the Phone host shows, null when it is closed. `introActions`: the group of its buttons. A
 * window that the host closes stays closed for the same Intro, until `reopen`.
 */
export const useIntroWindow = (
  view: PlayerView,
  { problem, clearProblem }: HostActionGroup<'phoneHost'>,
): { content: IntroWindowContent | null; close: () => void; reopen: () => void } => {
  const lobby = view.phase === 'lobby' ? view.phoneHost : null;
  const isHostedLobby = lobby !== null;
  const introId = lobby?.introId ?? null;
  const [closedIntroId, setClosedIntroId] = useState<string | null>(null);

  useEffect(() => {
    if (introId !== null) {
      clearProblem();
    }
  }, [introId, clearProblem]);

  useEffect(() => {
    if (!isHostedLobby && problem !== null) {
      clearProblem();
    }
  }, [isHostedLobby, problem, clearProblem]);

  const isClosed = !isHostedLobby || (introId !== null && introId === closedIntroId);

  const close = (): void => {
    setClosedIntroId(introId);
    clearProblem();
  };

  return {
    content: isClosed ? null : contentOf(introId, problem),
    close,
    reopen: () => setClosedIntroId(null),
  };
};
