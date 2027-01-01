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

export type IntroWindowState = {
  /** Null when the window is closed. */
  content: IntroWindowContent | null;
  isSending: boolean;
  startGame: (introId: string) => void;
  /** Opens the Host sheet when the view shows the Lobby, whatever the answer of the server is. */
  goBackToLobby: (introId: string) => void;
  /** The window stays closed for the same Intro, until `reopen`. */
  close: () => void;
  reopen: () => void;
};

/** The Intro window of the Phone host. `introActions`: the group of its buttons. */
export const useIntroWindow = (
  view: PlayerView,
  { actions, sending, problem, clearProblem }: HostActionGroup<'phoneHost'>,
  openLobbySheet: () => void,
): IntroWindowState => {
  const lobby = view.phase === 'lobby' ? view.phoneHost : null;
  const isHostedLobby = lobby !== null;
  const introId = lobby?.introId ?? null;
  const [closedIntroId, setClosedIntroId] = useState<string | null>(null);
  const [introIdToLeave, setIntroIdToLeave] = useState<string | null>(null);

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

  useEffect(() => {
    if (introIdToLeave === null || introIdToLeave === introId) {
      return;
    }

    setIntroIdToLeave(null);

    if (isHostedLobby && introId === null) {
      openLobbySheet();
    }
  }, [introIdToLeave, introId, isHostedLobby, openLobbySheet]);

  const isClosed = !isHostedLobby || (introId !== null && introId === closedIntroId);

  const close = (): void => {
    setClosedIntroId(introId);
    clearProblem();
  };

  return {
    content: isClosed ? null : contentOf(introId, problem),
    isSending: sending,
    startGame: (id) => {
      setIntroIdToLeave(null);
      void actions.startGame({ introId: id });
    },
    goBackToLobby: (id) => {
      setIntroIdToLeave(id);
      void actions.stopIntro({ introId: id });
    },
    close,
    reopen: () => setClosedIntroId(null),
  };
};
