import type { AnswerMode, ClockView } from '../../../shared/game';
import type { Dictionary, GameProblem } from '../../shared/i18n';
import { useAction } from '../../shared/useAction';
import { clearDraft, saveDraft, type Draft } from '../draft';
import { sendPlayerAction } from '../playerActions';

export type AnswerProps = {
  t: Dictionary;
  playerKey: string;
  position: number;
  cardKey: string;
  clock: ClockView | null;
};

export const useGiveAnswer = (
  playerKey: string,
  position: number,
  mode: AnswerMode,
  cardKey: string,
): { sending: boolean; problem: GameProblem | null; send: (answer: Draft) => void } => {
  const giving = useAction();

  const send = (answer: Draft): void => {
    const sendAndClearDraft = (): Promise<GameProblem | null> => {
      clearDraft();

      return sendPlayerAction(playerKey, { name: 'answer', position, ...answer, mode });
    };

    void giving.run(sendAndClearDraft).then((result) => {
      if (result === 'refused') {
        saveDraft(cardKey, answer);
      }
    });
  };

  return { sending: giving.sending, problem: giving.problem === 'not-your-turn' ? null : giving.problem, send };
};
