import type { ReactNode } from 'react';

import type { PlayingPlayerView } from '../../../shared/game';
import { useHostControls } from '../../hostControls/hostControls';
import type { OpenVerdict } from '../gameScreen';
import { InfoScreen } from '../InfoScreen';
import { usePhoneHost } from './phoneHost';
import { VerdictScreen } from './VerdictScreen';
import { WindowAboveSheet } from './WindowAboveSheet';

/**
 * The Verdict above the Host sheet and its windows. When the server refused the Verdict and it is not open any more, the
 * window shows the reason.
 */
export const VerdictWindow = ({
  view,
  verdict,
  onClose,
}: {
  view: PlayingPlayerView;
  /** Null: no Verdict to show. */
  verdict: OpenVerdict | null;
  onClose: () => void;
}): ReactNode => {
  const { t } = useHostControls();
  const { verdictActions } = usePhoneHost();
  const { problem, clearProblem } = verdictActions;

  if (verdict) {
    const isOwnTurn = verdict.active.id === view.me.id;

    return (
      <WindowAboveSheet label={isOwnTurn ? t.verdictTitleOwn : t.verdictTitle(verdict.active.name)} onClose={onClose}>
        <VerdictScreen t={t} {...verdict} isOwnTurn={isOwnTurn} hostActions={verdictActions} />
      </WindowAboveSheet>
    );
  }

  return (
    problem && (
      <WindowAboveSheet label={t.gameErrors[problem]} onClose={clearProblem}>
        <InfoScreen role="alert" title={t.gameErrors[problem]} />
      </WindowAboveSheet>
    )
  );
};
