// The moves about who sits at the table (MPS 07): a player joins during the game (with a phone, or added by the host
// for the TV), the host removes a player (also the active one, in the steal window, or everybody), a removed phone
// sends its moves, and the host tries to play for a player who has a phone. The rules are in `playerRules.ts`.
import fc from 'fast-check';

import type { GameState } from '../server/game/state';
import type { Seat } from '../shared/game';
import { toGuessing, fairStep } from './endMoves';
import { move, type Sent, type SimCommand } from './harness';
import { guestName, joinChange, mayJoin, playerCounts, removeChange } from './playerRules';
import { claim, thiefPicks, wrongLock } from './stealMoves';
import { mayTrade, tradeChange } from './tokenMoves';
import {
  activeId,
  answerOf,
  gapChange,
  gapOf,
  mayChooseGap,
  sendAs,
  sendByHost,
  sendGap,
  type PlayerRoute,
} from './turnMoves';

/**
 * A player joins: with a phone (`/join`) or added by the host (a seat for the TV). In a running game the player waits
 * for the next round with a start card. Refused when the table is full or the deck has no card for the start card.
 */
const joining = (phone: boolean): SimCommand =>
  move(`join(${phone ? 'phone' : 'host'})`, async (sim, state) => {
    // With more players the next game could not start on the songs of a small deck (a start card each, and one more)
    if (state.players.length + 2 > sim.cards.size) return null;
    const name = guestName(sim);
    const res = await (phone ? sim.send('/join', { name }) : sim.send('/host/players', { name }));
    if (phone && res.ok) sim.seats.push(JSON.parse(await res.clone().text()) as Seat);
    return { res, expect: mayJoin(state) ? 'ok' : 'refused', changes: joinChange(phone) } satisfies Sent;
  });
const joinMove = fc.boolean().map(joining);

/**
 * The host removes a player: by id. The game accepts it for any player of a game that has not ended.
 * @param label - What the failure report shows.
 * @param pick - Which id to send for this game (it may be an id that is no player).
 */
export const removal = (label: string, pick: (state: GameState) => string): SimCommand =>
  move(label, async (sim, state) => {
    const id = pick(state);
    const res = await sim.send(`/host/players/${id}`, {}, undefined, 'DELETE');
    const may = state.phase !== 'ended' && state.players.some((player) => player.id === id);
    return { res, expect: may ? 'ok' : 'refused', changes: removeChange(id) } satisfies Sent;
  });

/**
 * The host removes a player at any moment: the active one, or any other, or an id that is no player (a seat that the
 * host removed before, or one that never existed). The state decides what the game must answer.
 */
const removeMove = fc
  .record({ who: fc.constantFrom('active', 'active', 'other', 'other', 'other', 'gone'), index: fc.nat() })
  .map(({ who, index }) =>
    removal(`remove(${who === 'other' ? `seat=${index}` : who})`, (state) => {
      if (who === 'active') return activeId(state);
      if (who === 'gone') return state.removed[0]?.id ?? 'nobody';
      return state.players[index % (state.players.length || 1)]?.id ?? 'nobody';
    }),
  );

const REMOVED_ROUTES: PlayerRoute[] = ['select', 'pick', 'lock-in', 'claim', 'steal', 'skip', 'trade'];

/** The phone of a removed player sends a move (any kind, the right gap or not): refused as an unknown seat, nothing changes. */
const removedPhoneMove = fc.constantFrom(...REMOVED_ROUTES).map((route) =>
  move(`removedPhone(${route})`, async (sim, state) => {
    const gone = sim.seats.filter(({ playerId }) => !state.players.some(({ id }) => id === playerId));
    if (!gone.length) return null;
    const res = await sendAs(sim, state, gone[0].playerId, route, { gap: 0 });
    const text = await res.clone().text();
    // A removed seat is no player: the answer must say so, not only "no"
    if (res.ok || !text.includes('no-seat')) throw new Error(`a removed phone got ${res.status} ${text}`);
    return { res, expect: 'refused' } satisfies Sent;
  }),
);

/**
 * The host plays for a player who has a phone: the turn (gap, lock-in) of the active one, or a steal, a claim or a
 * trade for any player with a phone. The host's routes are for seats without a phone: always refused, as `has-phone`.
 */
const hostForPhoneMove = fc
  .record({ route: fc.constantFrom<PlayerRoute>('pick', 'lock-in', 'claim', 'steal', 'trade'), index: fc.nat() })
  .map(({ route, index }) =>
    move(`hostForPhone(${route})`, async (sim, state) => {
      const phones = state.players.filter(({ phone }) => phone);
      const active = state.players.find(({ id }) => id === activeId(state));
      // The turn routes act for the active player, the others name a player
      const who =
        route === 'pick' || route === 'lock-in'
          ? active?.phone
            ? active
            : undefined
          : phones[index % (phones.length || 1)];
      if (!who || state.phase !== 'playing' || !state.table) return null;
      const res = await sendByHost(sim, state, who.id, route, { gap: 0 });
      const text = await res.clone().text();
      if (res.ok || !text.includes('has-phone')) throw new Error(`the host played for a phone: ${res.status} ${text}`);
      return { res, expect: 'refused' } satisfies Sent;
    }),
  );

/** A removal of the player that `pick` names, in the middle of a compound move. */
const removeWho = (label: string, pick: (state: GameState) => string | undefined): SimCommand =>
  removal(label, (state) => pick(state) ?? 'nobody');

/**
 * The host removes the active player, or the thief, in an open steal window: random moves seldom make a window with
 * a thief (a wrong lock-in, a challenger who presses, a pick or not). The removal of the active player gives the thief
 * the token back; the removal of the thief takes its player away with the steal.
 * @param who - Whom the host removes.
 * @param pick - The pick of the thief before the removal: none, a wrong gap or a right gap. (The random games use the
 * first two; a right pick is for the test of a thief who is removed with a right pick.)
 */
export const windowRemoval = (who: 'active' | 'thief', pick: 'none' | 'wrong' | 'right'): SimCommand => ({
  check: () => true,
  run: async (model, sim) => {
    for (const part of [
      toGuessing,
      wrongLock(pick === 'wrong' ? 2 : 1),
      claim(0, true),
      ...(pick === 'none' ? [] : [thiefPicks(pick === 'right')]),
    ])
      await part.run(model, sim);
    await removeWho(`remove(${who} in the window)`, (state) =>
      who === 'active' ? activeId(state) : state.table?.turn.thief?.playerId,
    ).run(model, sim);
  },
  toString: () => `removeInWindow(${who}${pick === 'none' ? '' : ', picked'})`,
});

/**
 * The host removes everybody, the non-active players first and the active one last, so nobody is left and the turn
 * waits. Then the host adds a player, and "Następny" starts a round for that player alone.
 */
const everybodyLeaves: SimCommand = {
  check: () => true,
  run: async (model, sim) => {
    const first = await sim.game();
    if (first.phase !== 'playing' || !first.table) return;
    for (let state = first; state.phase === 'playing' && state.players.length; state = await sim.game()) {
      const other = state.players.find(({ id }) => id !== activeId(state));
      await removeWho('remove(everybody)', () => other?.id ?? activeId(state)).run(model, sim);
    }
    const left = await sim.game();
    if (left.phase !== 'playing' || left.players.length) return;
    // The game waits: "Następny" is refused (the next move of the fair steps adds the player first)
    await fairStep('none').run(model, sim);
    await fairStep('none').run(model, sim);
    const now = await sim.game();
    if (now.phase === 'playing' && now.table?.turn.step === 'guessing' && now.players.length === 1)
      playerCounts.everybodyThenAdd += 1;
  },
  toString: () => 'removeEverybody',
};

const MAX_TRADE_STEPS = 60;

/** The active player locks in the right gap with the right answer: it gives a token (at the reveal). */
const rightLockIn = move('rightLockIn', async (sim, state) => {
  const gap = gapOf(state, 'right');
  if (!mayChooseGap(state, gap)) return null;
  const res = await sendGap(sim, state, 'lock-in', { gap, ...answerOf(state, 'right') });
  return { res, expect: 'ok', changes: gapChange('lock-in', gap) } satisfies Sent;
});

/** The host confirms the right gap for the active player without a phone (the title step starts). */
const rightPick = move('pick(host)', async (sim, state) => {
  const gap = gapOf(state, 'right');
  if (!mayChooseGap(state, gap) || state.table?.turn.gap !== null) return null;
  const res = await sendGap(sim, state, 'pick', { gap });
  return { res, expect: 'ok', changes: gapChange('pick', gap) } satisfies Sent;
});

/**
 * A player without a phone gets to 3 tokens (the host locks in the right answer for it, again and again) and the host
 * trades them for a card. Random moves seldom bring a token to a seat without a phone.
 */
const hostTrade: SimCommand = {
  check: () => true,
  run: async (model, sim) => {
    // A game with no seat for the TV gets one (it joins the order at the next round)
    if ((await sim.game()).players.every(({ phone }) => phone)) await joining(false).run(model, sim);
    for (let i = 0; i < MAX_TRADE_STEPS; i += 1) {
      const state = await sim.game();
      const guest = state.players.find(({ phone, id }) => !phone && mayTrade(state, id));
      if (state.phase !== 'playing' || !state.table || !state.players.some(({ phone }) => !phone)) return;
      if (guest) {
        await move('trade(host)', async (s, now) => {
          const res = await sendAs(s, now, guest.id, 'trade');
          return { res, expect: 'ok', changes: tradeChange(guest.id) } satisfies Sent;
        }).run(model, sim);
        return;
      }
      const active = state.players.find(({ id }) => id === activeId(state));
      // The turn of a seat without a phone gets the right answer; other steps go on the fair way
      if (active && !active.phone && state.table.turn.step === 'guessing' && !state.table.paused) {
        await rightPick.run(model, sim);
        await rightLockIn.run(model, sim);
      } else await fairStep('none', true).run(model, sim);
    }
  },
  toString: () => 'hostTrade',
};

const MAX_ROUND_STEPS = 60;

/**
 * A player joins during the game, and the game plays on until the next round starts: the new player is at the end of the order then (`seatingRules`).
 * @param phone - Whether the player joins with a phone.
 */
const lateJoinRound = (phone: boolean): SimCommand => ({
  check: () => true,
  run: async (model, sim) => {
    const first = await sim.game();
    if (first.phase !== 'playing' || !first.table) return;
    const { round } = first.table;
    await joining(phone).run(model, sim);
    for (let i = 0; i < MAX_ROUND_STEPS; i += 1) {
      const state = await sim.game();
      if (state.phase !== 'playing' || (state.table?.round ?? round) > round) return;
      await fairStep('none', true).run(model, sim);
    }
  },
  toString: () => `lateJoinRound(${phone ? 'phone' : 'host'})`,
});

/** The slot of the move list for the table: joins, removals and the cases that random moves seldom reach. */
export const playerMoves: fc.Arbitrary<SimCommand>[] = [
  fc.oneof(
    { arbitrary: joinMove, weight: 2 },
    { arbitrary: removeMove, weight: 2 },
    { arbitrary: removedPhoneMove, weight: 1 },
    { arbitrary: hostForPhoneMove, weight: 1 },
    { arbitrary: fc.constant(hostTrade), weight: 1 },
    {
      arbitrary: fc.constantFrom(
        windowRemoval('active', 'none'),
        windowRemoval('active', 'wrong'),
        windowRemoval('thief', 'none'),
        windowRemoval('thief', 'wrong'),
      ),
      weight: 2,
    },
    { arbitrary: fc.constant(everybodyLeaves), weight: 1 },
    { arbitrary: fc.boolean().map(lateJoinRound), weight: 1 },
  ),
];
