// Every rule that the simulator checks after each move, in one list: the random games and the fair games use it.
import { endsByTheRules, hostCanGoOn } from './endRules';
import type { Invariant } from './harness';
import { basicInvariants } from './invariants';
import { noSongBeforeReveal } from './leaks';
import { clockFitsStep, clocksFollowPause } from './pauseRules';
import { removedPhonesKnow, seatingRules } from './playerRules';
import { oneThiefPerWindow, stealWindowOpens } from './stealMoves';
import { verdictRespectsCap } from './tokenRules';
import { undoSteps } from './undoRules';

export const allInvariants: readonly Invariant[] = [
  ...basicInvariants,
  noSongBeforeReveal,
  oneThiefPerWindow,
  stealWindowOpens,
  verdictRespectsCap,
  clocksFollowPause,
  clockFitsStep,
  endsByTheRules,
  hostCanGoOn,
  undoSteps,
  seatingRules,
  removedPhonesKnow,
];
