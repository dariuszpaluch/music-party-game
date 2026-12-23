import { useEffect, useState, type ReactNode } from 'react';

import type { UndoView } from '../../shared/game';
import type { useAction } from '../shared/useAction';
import { Button } from '../ui/Button';
import { ConfirmDialog } from './ConfirmDialog';
import { useHostControls } from './hostControls';

/** `action`: the in-flight and problem state of the screen, which shows the refusal. */
export const UndoButton = ({
  undo,
  paused = false,
  action,
  onUndone,
}: {
  undo: UndoView | null;
  paused?: boolean;
  action: ReturnType<typeof useAction>;
  /** Runs only when the server took the Undo. */
  onUndone?: () => void;
}): ReactNode => {
  const { t, sender } = useHostControls();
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
    void action
      .run(() => sender.send({ name: 'undo', move, depth }))
      ?.then((refused) => {
        setAsking(false);

        if (!refused) {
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
          busy={action.sending}
          onConfirm={confirm}
          onCancel={() => setAsking(false)}
        />
      )}
    </>
  );
};
