import { useEffect, useState, type ReactNode } from 'react';

import type { UndoView } from '../../shared/game';
import type { GameProblem } from '../shared/i18n';
import { postAction } from '../shared/postAction';
import { Button } from '../ui/Button';
import { ConfirmDialog } from './ConfirmDialog';
import { useTvText } from './tvLang';

export const UndoButton = ({
  undo,
  paused = false,
  onProblem,
}: {
  undo: UndoView | null;
  paused?: boolean;
  onProblem: (problem: GameProblem | null) => void;
}): ReactNode => {
  const t = useTvText();
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!undo) {
      setAsking(false);
    }
  }, [undo]);

  const confirm = (): void => {
    if (!undo) {
      return;
    }

    setSending(true);
    postAction('/api/host/game/undo', { move: undo.move, depth: undo.depth })
      .then(onProblem)
      .finally(() => {
        setSending(false);
        setAsking(false);
      });
  };

  return (
    <>
      <Button
        variant="secondary"
        icon="undo-2"
        data-testid="undo"
        disabled={!undo || paused}
        onClick={() => setAsking(true)}
      >
        {t.undo}
      </Button>
      {asking && undo && (
        <ConfirmDialog
          title={t.undoQuestion(undo.move, undo.player)}
          lead={t.undoLead}
          busy={sending}
          onConfirm={confirm}
          onCancel={() => setAsking(false)}
        />
      )}
    </>
  );
};
