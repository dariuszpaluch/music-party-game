// Every rule that the simulator checks after each move, in one list: the random games and the fair games use it.
import { endsByTheRules, hostCanGoOn } from './endMoves';
import type { Invariant } from './harness';
import { clocksFollowPause, clockFitsStep } from './hostMoves';
import { basicInvariants } from './invariants';
import { noSongBeforeReveal } from './leaks';
import { removedPhonesKnow, seatingRules } from './playerRules';
import { oneThiefPerWindow } from './stealMoves';
import { verdictRespectsCap } from './tokenRules';
import { undoSteps } from './undoRules';

export const allInvariants: readonly Invariant[] = [
  ...basicInvariants,
  noSongBeforeReveal,
  oneThiefPerWindow,
  verdictRespectsCap,
  clocksFollowPause,
  clockFitsStep,
  endsByTheRules,
  hostCanGoOn,
  undoSteps,
  seatingRules,
  removedPhonesKnow,
];
