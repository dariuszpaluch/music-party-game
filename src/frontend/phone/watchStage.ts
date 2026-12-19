import type { TurnView } from '../../shared/game';

export type WatchStage = 'selecting' | 'typing' | 'stealopen' | 'othersteals' | 'isteal' | 'stealdone' | 'reveal';

/** `stealdone` also covers a Thief's Selection that ran out of time: my steal is over either way. */
export const watchStage = (turn: TurnView, meId: string): WatchStage => {
  if (turn.reveal) {
    return 'reveal';
  }

  const { steal } = turn;

  if (!steal) {
    return turn.confirmedSelection === null ? 'selecting' : 'typing';
  }

  if (!steal.thief) {
    return 'stealopen';
  }

  if (steal.thief.playerId !== meId) {
    return 'othersteals';
  }

  return steal.thief.selecting ? 'isteal' : 'stealdone';
};
