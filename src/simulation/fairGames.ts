// Fair games: every player picks the right gap and the host presses "Następny" after each reveal. Such a game must end
// in a number of turns that follows from the rules, and "play again" must give a second game that does the same.
import fc from 'fast-check';

import { MAX_TARGET, MIN_TARGET } from '../shared/game';
import { allInvariants } from './allInvariants';
import { fairStep, playAgain, type Typist } from './endMoves';
import { latestGame, startSim, type GameSetup } from './harness';
import { undoTheEnd } from './undoMoves';

/** A fair game: how it starts and who types the right answer. */
type FairGame = { setup: GameSetup; typist: Typist };

const FAIR_TARGET = MIN_TARGET + 1;
// Not the 4 of `fairRun` (endMoves.ts): these games are longer, so a full check of every 6th step is enough
const FULL_CHECK_EVERY = 6;
/** A turn takes 4 steps at most (lock-in, the window, a verdict, "Następny"); more means the game is stuck. */
const MAX_STEPS_PER_TURN = 4;

/**
 * The set-up of a fair game: the players without a phone are none, the steal window comes by chance.
 * @param players - How many players.
 * @param editions - The decks.
 * @param target - The target of cards.
 */
const setupArb = (players: fc.Arbitrary<number>, editions: GameSetup['editions'], target: fc.Arbitrary<number>) =>
  fc.record({
    players,
    phoneless: fc.constant(0),
    target,
    editions: fc.constant(editions),
    stealWindow: fc.boolean(),
    appSeed: fc.noShrink(fc.integer()),
  });

/**
 * The kinds of fair games: a big deck where the first seat types the right answer (the game ends by the target, and
 * the first seat reaches the cap of tokens), a big deck where the first leader of a tie-break round types (a tie-break
 * round decides), and the small deck where nobody types and everybody stays level (it ends when the deck is used up).
 * Each kind has its own games, so the test can count on every case.
 */
export const fairGameKinds: Record<string, fc.Arbitrary<FairGame>> = {
  target: fc.record({
    setup: setupArb(fc.integer({ min: 2, max: 3 }), ['aaae0008'], fc.integer({ min: MIN_TARGET, max: FAIR_TARGET })),
    typist: fc.constant<Typist>('first'),
  }),
  tieBreak: fc.record({
    setup: setupArb(fc.integer({ min: 2, max: 3 }), ['aaae0008'], fc.integer({ min: MIN_TARGET, max: FAIR_TARGET })),
    typist: fc.constant<Typist>('tieBreaker'),
  }),
  deck: fc.record({
    setup: setupArb(fc.integer({ min: 2, max: 4 }), ['aaae0017'], fc.integer({ min: MIN_TARGET, max: MAX_TARGET })),
    typist: fc.constant<Typist>('none'),
  }),
};

/**
 * The turns of a fair game, from the rules and not from the game's code. Everybody starts with 1 card and a right gap
 * gives a card, so after `target - 1` rounds every player is at the target.
 * - `first`: that player has more tokens, leads alone, and the game ends after that round.
 * - `tieBreaker`: nobody leads, a tie-break round of every player follows, and its first player wins on tokens.
 * - `none`: everybody stays level, so only the deck ends the game: its cards, and the first card of the turn.
 * @param game - The fair game.
 * @param deck - The cards in the deck after the start.
 * @returns the number of turns.
 */
export const turnsOfFairGame = ({ setup: { players, target }, typist }: FairGame, deck: number): number =>
  typist === 'first' ? players * (target - 1) : typist === 'tieBreaker' ? players * target : deck + 1;

/**
 * Plays a fair game to its end and counts the turns.
 * @param sim - The game.
 * @param typist - Who types the right answer.
 * @param bound - The turns it must take.
 * @returns the turns played.
 */
const playToTheEnd = async (
  sim: Awaited<ReturnType<typeof startSim>>,
  typist: Typist,
  bound: number,
): Promise<number> => {
  const [quick, full] = [fairStep(typist, true), fairStep(typist)];
  let turns = 0;
  for (let step = 0; step < bound * MAX_STEPS_PER_TURN; step += 1) {
    const state = await latestGame(sim);
    if (state.phase !== 'playing') return turns;
    if (state.table?.turn.step === 'guessing') turns += 1;
    await (step % FULL_CHECK_EVERY === FULL_CHECK_EVERY - 1 ? full : quick).run({}, sim);
  }
  return turns;
};

/**
 * The property: the game ends in exactly the turns the rules give; after "play again" the next game does the same.
 * @param decksDir - The folder of the test decks.
 * @param games - The kind of fair games.
 */
export const fairGamesEndInKnownTurns = (decksDir: string, games: fc.Arbitrary<FairGame>) =>
  fc.asyncProperty(games, async (game) => {
    const sim = await startSim(game.setup, decksDir, allInvariants);
    try {
      for (let played = 1; played <= (game.setup.stealWindow ? 2 : 1); played += 1) {
        const start = await sim.game();
        const bound = turnsOfFairGame(game, start.table?.deck.length ?? 0);
        const turns = await playToTheEnd(sim, game.typist, bound);
        const end = await sim.game();
        if (end.phase !== 'ended' || turns !== bound)
          throw new Error(`game ${played}: phase ${end.phase} after ${turns} turns, it must end after ${bound}`);
        // The end is taken back and comes again the same way
        await undoTheEnd.run({}, sim);
        await playAgain.run({}, sim);
      }
    } finally {
      await sim.stop();
    }
  });
