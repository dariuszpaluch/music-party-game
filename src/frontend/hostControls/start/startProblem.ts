import type { GameError } from '../../../shared/game';
import type { GameProblem } from '../../shared/i18n';

const ANOTHER_SCREEN_WAS_FASTER: readonly GameError[] = ['already-started', 'intro-over'];

/** What to tell the host about a refused start. Null when another screen was faster: the next view shows the result. */
export const startProblemOf = (refusal: GameProblem | null): GameProblem | null =>
  ANOTHER_SCREEN_WAS_FASTER.some((code) => code === refusal) ? null : refusal;
