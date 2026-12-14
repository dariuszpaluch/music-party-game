// The moves that spend or give tokens: skip the song (1 token), trade tokens for a card (3), and the host's verdict on
// an answer ("+1 żeton" or "Nie"). Each move reads the stored game and decides what the app must answer; the token
// rules are checked in the `changes` of each move. The range of tokens is `tokensInRange` in `invariants.ts`.
import fc from 'fast-check';

import type { GameState, Table } from '../server/game/state';
import { turnIdOf } from '../server/game/views';
import { SKIP_COST, TRADE_COST } from '../shared/game';
import { clockCaseMove } from './clockMoves';
import { fairStep, toGuessing, withEndMoves } from './endMoves';
import { latestGame, move, type Sent, type SimCommand } from './harness';
import { revealGivesCardOnce } from './reveals';
import { tokensChangedOnly, tokensOf, verdictChange } from './tokenRules';
import { actorsOf, answerOf, gapChange, gapOf, mayChooseGap, nextChange, sendAs, sendGap } from './turnMoves';

/**
 * The table of a running game that is not paused: the only time a phone may spend tokens.
 * @param state - The stored game.
 * @returns the table, or undefined.
 */
const runningTable = (state: GameState): Table | undefined =>
  state.phase === 'playing' && state.table && !state.table.paused ? state.table : undefined;

/**
 * Picks a seat. `able`: one of the seats that pass `may`, so most moves are accepted; none: nothing is sent.
 * @param seats - All seats.
 * @param index - The generated number.
 * @param may - Whether the seat may do the move now.
 * @param able - Whether to look for a seat that may.
 * @returns the seat, or undefined when `able` finds none.
 */
const pickSeat = <T extends { playerId: string }>(
  seats: readonly T[],
  index: number,
  may: (seat: T) => boolean,
  able: boolean,
): T | undefined => {
  const pool = able ? seats.filter(may) : seats;
  return pool.length ? pool[index % pool.length] : undefined;
};

/**
 * Skip: the player paid 1 token, the song went to the discard pile (not shown anywhere: `leaks.ts`), and the same
 * player guesses the top card of the deck, with no gap and no answer.
 * @param playerId - Who skipped.
 */
const skipChange =
  (playerId: string): NonNullable<Sent['changes']> =>
  (before, after) => {
    const [was, now] = [before.table, after.table];
    if (!was || !now) throw new Error('no table');
    tokensChangedOnly(before, after, playerId, tokensOf(before, playerId) - SKIP_COST);
    if (!now.discard.some(({ trackId }) => trackId === was.turn.card.trackId))
      throw new Error('the skipped song is not on the discard pile');
    if (now.discard.length !== was.discard.length + 1) throw new Error('the discard pile did not grow by one card');
    if (now.turn.card.trackId !== was.deck[0]?.trackId) throw new Error('the new song is not the top card of the deck');
    if (now.deck.length !== was.deck.length - 1) throw new Error('the deck did not lose one card');
    const { turn } = now;
    if (turn.playerId !== was.turn.playerId || turn.step !== 'guessing' || turn.gap !== null || turn.answer)
      throw new Error(`the new turn is ${turn.playerId} in ${turn.step}, gap ${turn.gap}, answer ${!!turn.answer}`);
  };

/**
 * A player skips the song. `able`: the active player with a token, so most skips are accepted (fair steps bring the
 * turn to the guessing first); the others are raw.
 */
const skipMove = fc.record({ seat: fc.nat(), able: fc.boolean() }).map(({ seat, able }): SimCommand => {
  const once = skipOnce(seat, able);
  return able
    ? {
        check: () => true,
        run: async (model, sim) => {
          for (const part of [toGuessing, once]) await part.run(model, sim);
        },
        toString: () => once.toString(),
      }
    : once;
});

/**
 * One skip request.
 * @param seat - Which seat (an index into the seats that are picked from).
 * @param able - Pick only from the seats that may skip.
 */
const skipOnce = (seat: number, able: boolean): SimCommand =>
  move(`skip(seat=${seat}${able ? ', able' : ''})`, async (sim, state) => {
    const table = runningTable(state);
    const may = ({ playerId }: { playerId: string }): boolean =>
      !!table &&
      table.turn.playerId === playerId &&
      table.turn.step === 'guessing' &&
      tokensOf(state, playerId) >= SKIP_COST &&
      table.deck.length > 0;
    // A skip has no host route: a player without a phone cannot skip
    const who = pickSeat(sim.seats, seat, may, able);
    if (!who) return null;
    const res = await sendAs(sim, state, who.playerId, 'skip');
    return { res, expect: may(who) ? 'ok' : 'refused', changes: skipChange(who.playerId) } satisfies Sent;
  });

/**
 * Trade: the player paid 3 tokens and got the top card of the deck on their timeline (still sorted: the invariant);
 * the deck lost that card, and the song of the turn did not change.
 * @param playerId - Who traded.
 */
export const tradeChange =
  (playerId: string): NonNullable<Sent['changes']> =>
  (before, after) => {
    const card = before.table?.deck[0];
    const [was, now] = [
      before.players.find(({ id }) => id === playerId),
      after.players.find(({ id }) => id === playerId),
    ];
    if (!card || !was || !now) throw new Error('no card to trade');
    tokensChangedOnly(before, after, playerId, was.tokens - TRADE_COST);
    if (
      now.timeline.length !== was.timeline.length + 1 ||
      !now.timeline.some(({ trackId }) => trackId === card.trackId)
    )
      throw new Error(`the top card of the deck is not on the timeline of ${playerId}`);
    // Not a card more or less on any other timeline
    for (const player of before.players.filter(({ id }) => id !== playerId))
      if (after.players.find(({ id }) => id === player.id)?.timeline.length !== player.timeline.length)
        throw new Error(`the timeline of ${player.id} changed`);
    if (after.table?.deck.length !== (before.table?.deck.length ?? 0) - 1)
      throw new Error('the deck did not lose one card');
    if (after.table?.turn.card.trackId !== before.table?.turn.card.trackId) throw new Error('a trade changed the song');
    // A new card shifts the gaps: the active player who traded while guessing (also in the title step) must pick again,
    // with the gap-pick clock. Any other trade leaves the turn as it was.
    const [turnWas, turn] = [before.table?.turn, after.table?.turn];
    if (turnWas?.playerId === playerId && turnWas.step === 'guessing') {
      activeTradeCounts[turnWas.gap === null ? 'guessing' : 'title'] += 1;
      if (turn?.gap !== null || turn?.clock?.name !== 'gapPick')
        throw new Error(`the trade of the active player left the gap ${turn?.gap} and the clock ${turn?.clock?.name}`);
    } else if (turn?.gap !== turnWas?.gap || turn?.step !== turnWas?.step) throw new Error('a trade changed the turn');
  };

/** How the trades of the active player were seen: while they guessed, and in the title step (a gap picked). The test reads it. */
export const activeTradeCounts = { guessing: 0, title: 0 };

/** Sets the counts of the active player's trades back to zero. */
export const resetActiveTradeCounts = (): void => {
  Object.assign(activeTradeCounts, { guessing: 0, title: 0 });
};

/**
 * Whether a player may trade now: the game runs, the deck has a card, the player has 3 tokens, and is not the active player who locked in
 * (that player may not change their timeline before the reveal).
 * @param state - The stored game.
 * @param playerId - Who trades.
 */
export const mayTrade = (state: GameState, playerId: string): boolean => {
  const table = runningTable(state);
  return (
    !!table &&
    table.deck.length > 0 &&
    tokensOf(state, playerId) >= TRADE_COST &&
    !(table.turn.step === 'stealing' && table.turn.playerId === playerId)
  );
};

/** A player trades 3 tokens for a card. `able`: a player who may (3 tokens, a deck, not locked in), so most trades are accepted. */
const tradeMove = fc.record({ seat: fc.nat(), able: fc.boolean() }).map(({ seat, able }) =>
  move(`trade(seat=${seat}${able ? ', able' : ''})`, async (sim, state) => {
    const who = pickSeat(actorsOf(sim, state), seat, ({ playerId }) => mayTrade(state, playerId), able);
    if (!who) return null;
    const res = await sendAs(sim, state, who.playerId, 'trade');
    return {
      res,
      expect: mayTrade(state, who.playerId) ? 'ok' : 'refused',
      changes: tradeChange(who.playerId),
    } satisfies Sent;
  }),
);

const MAX_ACTIVE_TRADE_STEPS = 40;

/**
 * The active player trades while they guess: in the gap pick, or in the title step (`picked`: the right gap is confirmed
 * first). The first seat types the right answers in fair steps until it has 3 tokens at its turn. Random moves seldom get a
 * player with 3 tokens to a gap pick. Nothing is sent when the game does not come there.
 * @param picked - Whether the player confirms a gap before the trade.
 */
const activeTrade = (picked: boolean): SimCommand => ({
  check: () => true,
  run: async (model, sim) => {
    for (let i = 0; i < MAX_ACTIVE_TRADE_STEPS; i += 1) {
      const state = await latestGame(sim);
      const id = state.table?.turn.playerId ?? '';
      if (state.table?.turn.step !== 'guessing' || !mayTrade(state, id)) {
        if (state.phase !== 'playing') return;
        await fairStep('first', true).run(model, sim);
        continue;
      }
      if (picked && state.table.turn.gap === null) {
        const gap = gapOf(state, 'right');
        if (!mayChooseGap(state, gap)) return;
        await move('pick(active)', async (s, now) => {
          const res = await sendGap(s, now, 'pick', { gap });
          return { res, expect: 'ok', changes: gapChange('pick', gap) } satisfies Sent;
        }).run(model, sim);
      }
      await move('trade(active)', async (s, now) => {
        if (!mayTrade(now, id)) return null;
        const res = await sendAs(s, now, id, 'trade');
        return { res, expect: 'ok', changes: tradeChange(id) } satisfies Sent;
      }).run(model, sim);
      return;
    }
  },
  toString: () => `activeTrade(${picked ? 'title step' : 'gap pick'})`,
});

/**
 * The host presses "+1 żeton" or "Nie". It works once, on the answer of the revealed turn that waits for it, with the
 * id of that turn (`stale`: an old id, always refused). Not blocked by a pause: the host decides, as the code does.
 */
const verdictMove = fc
  .record({ accepted: fc.constantFrom(true, true, true, false), stale: fc.boolean(), able: fc.boolean() })
  .map(({ accepted, stale, able }) =>
    move(`verdict(${accepted ? '+1' : 'no'}${stale ? ', stale' : ''}${able ? ', able' : ''})`, async (sim, state) => {
      const { table } = state;
      const open =
        state.phase === 'playing' && table?.turn.step === 'revealed' && table.turn.answer?.verdict === 'pending';
      const turnId = table && !stale ? turnIdOf(table.turn.card.trackId) : 'old';
      // An `able` verdict waits for an answer that waits for it: nothing is sent before
      if (able && !open) return null;
      // A game with no running turn has no id to send: the request still must be refused
      const res = await sim.send('/host/game/answer', { accepted, turnId });
      return { res, expect: open && !stale ? 'ok' : 'refused', changes: verdictChange(accepted) } satisfies Sent;
    }),
  );

/**
 * Plays the turn one step on, the way a table would: the active player locks in (a typed answer, mostly the right one,
 * on the right gap or on any gap: the token does not depend on the gap), the steal window ends, the host judges an
 * answer that waits for it, else the host presses "Następny". It is the way to tokens: random moves seldom play
 * enough turns for a player to reach the cap. A paused or ended game, or a thief who picks: nothing is sent.
 */
const playOnMove = fc
  .record({
    gap: fc.oneof(
      { arbitrary: fc.constant('right' as const), weight: 1 },
      { arbitrary: fc.nat({ max: 20 }), weight: 2 },
    ),
    answer: fc.constantFrom<'right' | 'wrong' | 'empty'>('right', 'right', 'right', 'wrong', 'empty'),
    accepted: fc.boolean(),
  })
  .map(({ gap: choice, answer, accepted }) =>
    move(`playOn(gap=${choice}, answer=${answer}, ${accepted ? '+1' : 'no'})`, async (sim, state) => {
      const table = runningTable(state);
      if (!table) return null;
      const { turn } = table;
      if (turn.step === 'guessing') {
        const gap = gapOf(state, choice);
        if (!mayChooseGap(state, gap)) return null;
        const res = await sendGap(sim, state, 'lock-in', { gap, ...answerOf(state, answer) });
        return { res, expect: 'ok', kind: 'lock-in', changes: gapChange('lock-in', gap) } satisfies Sent;
      }
      if (turn.step === 'stealing') {
        if (turn.thief?.picking || !(await sim.clockRunsOut())) return null;
        return { expect: 'ok', kind: 'stealWindowEnds', changes: revealGivesCardOnce } satisfies Sent;
      }
      if (turn.answer?.verdict === 'pending') {
        const res = await sim.send('/host/game/answer', { accepted, turnId: turnIdOf(turn.card.trackId) });
        return { res, expect: 'ok', kind: 'verdict', changes: verdictChange(accepted) } satisfies Sent;
      }
      // The host removed everybody: "Następny" waits for a new player (the move `next` sends it and expects the refusal)
      if (!table.order.length && !table.pending.length) return null;
      return { res: await sim.send('/host/game/next'), expect: 'ok', kind: 'next', changes: nextChange } satisfies Sent;
    }),
  );

// Tokens come with the answers and the host's verdicts (so some players reach the cap); players spend them rarely
export const tokenMoves: fc.Arbitrary<SimCommand>[] = [playOnMove, withEndMoves(playOnMove), verdictMove];
/** Skip and trade: few are accepted, so the test undoes a big share of them. */
export const rareTokenMoves: fc.Arbitrary<SimCommand>[] = [
  fc.oneof(skipMove, skipMove, tradeMove, fc.boolean().map(activeTrade), clockCaseMove),
];
