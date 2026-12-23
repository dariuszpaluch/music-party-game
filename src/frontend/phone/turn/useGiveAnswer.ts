import type { AnswerMode, ClockView } from '../../../shared/game';
import type { Dictionary, GameProblem } from '../../shared/i18n';
import { clearDraft, saveDraft, type Draft } from '../draft';
import { usePlayerActions } from '../usePlayerActions';

export type AnswerProps = {
  t: Dictionary;
  position: number;
  cardKey: string;
  clock: ClockView | null;
};

export const useGiveAnswer = (
  position: number,
  mode: AnswerMode,
  cardKey: string,
): { sending: boolean; problem: GameProblem | null; send: (answer: Draft) => void } => {
  const giving = usePlayerActions();

  const send = (answer: Draft): void => {
    clearDraft();
    void giving.actions.answer({ position, ...answer, mode }).then((result) => {
      if (result === 'refused') {
        saveDraft(cardKey, answer);
      }
    });
  };

  return { sending: giving.sending, problem: giving.problem === 'not-your-turn' ? null : giving.problem, send };
};
