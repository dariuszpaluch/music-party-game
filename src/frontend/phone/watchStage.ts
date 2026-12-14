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
