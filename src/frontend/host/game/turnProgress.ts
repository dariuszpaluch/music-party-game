import type { StealWindow, TurnView } from '../../../shared/game';

/** The three progress pills of a turn: the gap, the title and artist, the confirmation. */
export const TURN_STEPS = 3;

export type PillState = 'done' | 'active' | 'waiting';

/**
 * Which step of the turn is running: 0 the gap, 1 the title and artist, 3 (all done) once the gap is locked and the
 * steal window runs. The confirmation pill has no running state of its own: the steal window is its own screen.
 * @param turn - The locked gap, the gap the phone points at and the steal window.
 * @returns the index of the running step; `TURN_STEPS` when every step is done.
 */
export const turnProgressOf = ({
  gap,
  pickedGap,
  steal,
}: Pick<TurnView, 'gap' | 'pickedGap'> & { steal: StealWindow | null }): number =>
  gap !== null || steal ? TURN_STEPS : pickedGap !== null ? 1 : 0;

/**
 * The state of each progress pill.
 * @param progress - The index from `turnProgressOf`.
 * @returns one state per step.
 */
export const pillStatesOf = (progress: number): PillState[] =>
  Array.from({ length: TURN_STEPS }, (_, i) => (i < progress ? 'done' : i === progress ? 'active' : 'waiting'));
