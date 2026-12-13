// The moves that spend or give tokens: skip the song (1 token), trade tokens for a card (3), and the host's verdict on
// an answer ("+1 żeton" or "Nie"). Each move reads the stored game and decides what the app must answer; the token
// rules are checked in the `changes` of each move. The range of tokens is `tokensInRange` in `invariants.ts`.
import fc from 'fast-check';

import type { GameState, Table } from '../server/game/state';
import { turnIdOf } from '../server/game/views';
import { MAX_TOKENS, SKIP_COST, TRADE_COST } from '../shared/game';
import { move, type Sent, type SimCommand } from './harness';
import { revealGivesCardOnce } from './stealMoves';
import { activeSeat, answerOf, gapChange, gapOf, mayChooseGap, nextChange, sendGap } from './turnMoves';

/**
 * The table of a running game that is not paused: the only time a phone may spend tokens.
 * @param state - The stored game.
 * @returns the table, or undefined.
 */
const runningTable = (state: GameState): Table | undefined =>
  state.phase === 'playing' && state.table && !state.table.paused ? state.table : undefined;

/**
 * The tokens of a player.
 * @param state - The stored game.
 * @param playerId - Who.
 */
const tokensOf = (state: GameState, playerId: string): number =>
  state.players.find(({ id }) => id === playerId)?.tokens ?? NaN;

/**
 * Throws when anybody but `who` has another number of tokens, or `who` has not `expected`.
 * @param before - The game before.
 * @param after - The game after.
 * @param who - The player whose tokens change.
 * @param expected - The tokens of `who` after.
 */
const tokensChangedOnly = (before: GameState, after: GameState, who: string, expected: number): void => {
  for (const { id } of before.players) {
    const want = id === who ? expected : tokensOf(before, id);
    if (tokensOf(after, id) !== want) throw new Error(`${id} has ${tokensOf(after, id)} tokens, not ${want}`);
  }
};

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

/** A player skips the song. `able`: the active player with a token, so most skips are accepted; the others are raw. */
const skipMove = fc.record({ seat: fc.nat(), able: fc.boolean() }).map(({ seat, able }) =>
  move(`skip(seat=${seat}${able ? ', able' : ''})`, async (sim, state) => {
    const table = runningTable(state);
    const may = ({ playerId }: { playerId: string }): boolean =>
      !!table &&
      table.turn.playerId === playerId &&
      table.turn.step === 'guessing' &&
      tokensOf(state, playerId) >= SKIP_COST &&
      table.deck.length > 0;
    const who = pickSeat(sim.seats, seat, may, able);
    if (!who) return null;
    const res = await sim.send('/player/skip', {}, who.token);
    return { res, expect: may(who) ? 'ok' : 'refused', changes: skipChange(who.playerId) } satisfies Sent;
  }),
);

/**
 * Trade: the player paid 3 tokens and got the top card of the deck on their timeline (still sorted: the invariant);
 * the deck lost that card, and the song of the turn did not change.
 * @param playerId - Who traded.
 */
const tradeChange =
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
  };

/** A player trades 3 tokens for a card. `able`: a player who may (3 tokens, a deck, not locked in), so most trades are accepted. */
const tradeMove = fc.record({ seat: fc.nat(), able: fc.boolean() }).map(({ seat, able }) =>
  move(`trade(seat=${seat}${able ? ', able' : ''})`, async (sim, state) => {
    const table = runningTable(state);
    // The active player who locked in may not change their timeline before the reveal
    const may = ({ playerId }: { playerId: string }): boolean =>
      !!table &&
      table.deck.length > 0 &&
      tokensOf(state, playerId) >= TRADE_COST &&
      !(table.turn.step === 'stealing' && table.turn.playerId === playerId);
    const who = pickSeat(sim.seats, seat, may, able);
    if (!who) return null;
    const res = await sim.send('/player/trade', {}, who.token);
    return { res, expect: may(who) ? 'ok' : 'refused', changes: tradeChange(who.playerId) } satisfies Sent;
  }),
);

/**
 * The host's verdict: the answer got the verdict asked for, and the active player got a token exactly when the host
 * accepted and they had less than `MAX_TOKENS`.
 * @param accepted - What the host pressed.
 */
const verdictChange =
  (accepted: boolean): NonNullable<Sent['changes']> =>
  (before, after) => {
    const turn = after.table?.turn;
    const active = before.table?.turn.playerId ?? '';
    const granted = accepted && tokensOf(before, active) < MAX_TOKENS;
    if (turn?.answer?.verdict !== (accepted ? 'given' : 'none') || turn.answer.tokenGranted !== granted)
      throw new Error(`the answer is ${JSON.stringify(turn?.answer)}, expected a token: ${granted}`);
    tokensChangedOnly(before, after, active, tokensOf(before, active) + (granted ? 1 : 0));
  };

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
        const res = await sendGap(sim, 'lock-in', activeSeat(sim, state), { gap, ...answerOf(state, answer) });
        return { res, expect: 'ok', changes: gapChange('lock-in', gap) } satisfies Sent;
      }
      if (turn.step === 'stealing') {
        if (turn.thief?.picking || !(await sim.clockRunsOut())) return null;
        return { expect: 'ok', changes: revealGivesCardOnce } satisfies Sent;
      }
      if (turn.answer?.verdict === 'pending') {
        const res = await sim.send('/host/game/answer', { accepted, turnId: turnIdOf(turn.card.trackId) });
        return { res, expect: 'ok', changes: verdictChange(accepted) } satisfies Sent;
      }
      return { res: await sim.send('/host/game/next'), expect: 'ok', changes: nextChange } satisfies Sent;
    }),
  );

// Tokens come with the answers and the host's verdicts (so some players reach the cap); players spend them rarely
export const tokenMoves: fc.Arbitrary<SimCommand>[] = [
  ...Array<fc.Arbitrary<SimCommand>>(2).fill(playOnMove),
  verdictMove,
  fc.oneof(skipMove, skipMove, tradeMove),
];
