import { useEffect, useState, type ReactNode } from 'react';

import type { UndoView } from '../../shared/game';
import { DICTIONARY, type GameProblem } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import { postAction } from '../shared/postAction';
import { ConfirmDialog } from './ConfirmDialog';

const t = DICTIONARY.pl;

/**
 * "Cofnij ruch" for the host controls: asks which move it would undo, then takes it back. Disabled when there is
 * nothing to undo or the game is paused.
 * @param props - The next undo step, whether the game is paused, the button style and where a refusal goes.
 * @returns the button and its confirmation.
 */
export const UndoButton = ({
  undo,
  paused = false,
  className,
  onProblem,
}: {
  undo: UndoView | null;
  paused?: boolean;
  className: string;
  onProblem: (problem: GameProblem | null) => void;
}): ReactNode => {
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);

  // The stack can be cleared under an open question (a join or a removal): do not ask again for the next move
  useEffect(() => {
    if (!undo) setAsking(false);
  }, [undo]);

  const confirm = (): void => {
    if (!undo) return;
    setSending(true);
    // The step is sent back: if a phone or the timer made another move meanwhile, the server refuses
    postAction('/api/host/game/undo', { move: undo.move, depth: undo.depth })
      .then(onProblem)
      .finally(() => {
        setSending(false);
        setAsking(false);
      });
  };

  return (
    <>
      <button
        type="button"
        className={className}
        data-testid="undo"
        disabled={!undo || paused}
        onClick={() => setAsking(true)}
      >
        <Icon name="undo-2" size={18} />
        {t.undo}
      </button>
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
