import { useState, type ReactNode } from 'react';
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

  const confirm = (): void => {
    setSending(true);
    postAction('/api/host/game/undo')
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
