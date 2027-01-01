import { useState, type ReactNode } from 'react';

import { Button } from '../ui/Button';
import { ConfirmDialog } from './ConfirmDialog';
import { useHostControls } from './hostControls';
import type { HostActions } from './useHostActions';

/** Asks before it ends the game. `isSending`: of the group of `endGame`; its screen shows the refusal. */
export const EndGameButton = ({
  from,
  isSending,
  endGame,
}: {
  from: 'results' | 'game';
  isSending: boolean;
  endGame: HostActions<'phoneHost'>['endGame'];
}): ReactNode => {
  const { t } = useHostControls();
  const [isAsking, setIsAsking] = useState(false);
  const isOnResults = from === 'results';

  const confirm = (): void =>
    void endGame().then((result) => {
      if (result !== 'busy') {
        setIsAsking(false);
      }
    });

  return (
    <>
      {isOnResults ? (
        <Button variant="primary" icon="rotate-ccw" data-testid="ranking-end-game" onClick={() => setIsAsking(true)}>
          {t.rankingEndGame}
        </Button>
      ) : (
        <Button variant="danger" outline icon="x" data-testid="end-game" onClick={() => setIsAsking(true)}>
          {t.endGame}
        </Button>
      )}
      {isAsking && (
        <ConfirmDialog
          title={isOnResults ? t.rankingEndGameTitle : t.confirmEndGame}
          lead={isOnResults ? t.rankingEndGameLead : t.confirmEndGameLead}
          busy={isSending}
          onConfirm={confirm}
          onCancel={() => setIsAsking(false)}
        />
      )}
    </>
  );
};
