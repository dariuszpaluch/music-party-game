import { endsByTheRules, hostCanGoOn } from './endRules';
import type { Invariant } from './harness';
import { basicInvariants } from './invariants';
import { noSongBeforeReveal } from './leaks';
import { clockFitsStep, clocksFollowPause } from './pauseRules';
import { removedPhonesKnow, playerRules } from './playerRules';
import { viewShowsSpends } from './spendViews';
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
  playerRules,
  removedPhonesKnow,
  viewShowsSpends,
];
