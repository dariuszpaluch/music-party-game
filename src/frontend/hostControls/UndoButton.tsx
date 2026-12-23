import { useEffect, useState, type ReactNode } from 'react';

import type { UndoView } from '../../shared/game';
import { Button } from '../ui/Button';
import { ConfirmDialog } from './ConfirmDialog';
import { useHostControls } from './hostControls';
import type { HostActionGroup } from './useHostActions';

/** `hostActions`: the group of the screen, which shows the refusal. */
export const UndoButton = ({
  undo,
  paused = false,
  hostActions: { actions, sending },
  onUndone,
}: {
  undo: UndoView | null;
  paused?: boolean;
  hostActions: HostActionGroup<'phoneHost'>;
  /** Runs only when the server took the Undo. */
  onUndone?: () => void;
}): ReactNode => {
  const { t } = useHostControls();
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    if (!undo) {
      setAsking(false);
    }
  }, [undo]);

  const confirm = (): void => {
    if (!undo) {
      return;
    }

    const { move, depth } = undo;
    void actions.undo({ move, depth }).then((result) => {
      if (result === 'busy') {
        return;
      }

      setAsking(false);

      if (result === 'accepted') {
        onUndone?.();
      }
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
