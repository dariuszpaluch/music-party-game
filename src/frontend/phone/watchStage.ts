import type { TurnView } from '../../shared/game';

/** The stages of someone else's turn on my phone (canvas `Phone-Watch`, prop `stage`). */
export type WatchStage = 'picking' | 'typing' | 'stealopen' | 'othersteals' | 'isteal' | 'stealdone' | 'reveal';

/**
 * Which stage of someone else's turn my phone shows, from the live turn. `stealdone` also covers a thief pick that ran
 * out of time: my steal is over either way.
 * @param turn - The turn of another player.
 * @param meId - My player id.
 * @returns the stage.
 */
export const watchStage = (turn: TurnView, meId: string): WatchStage => {
  if (turn.reveal) return 'reveal';
  const { steal } = turn;
  if (!steal) return turn.pickedGap === null ? 'picking' : 'typing';
  if (!steal.thief) return 'stealopen';
  if (steal.thief.playerId !== meId) return 'othersteals';
  return steal.thief.picking ? 'isteal' : 'stealdone';
};

/** The stages where the steal window is open or used. */
export type StealStage = Extract<WatchStage, 'stealopen' | 'othersteals' | 'isteal' | 'stealdone'>;

/**
 * Whether a stage is one of the steal stages.
 * @param stage - A stage of someone else's turn.
 * @returns true for `stealopen`, `othersteals`, `isteal` and `stealdone`.
 */
export const isStealStage = (stage: WatchStage): stage is StealStage =>
  stage === 'stealopen' || stage === 'othersteals' || stage === 'isteal' || stage === 'stealdone';
