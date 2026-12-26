import fc from 'fast-check';

import type { GameState, Table } from '../server/game/state';
import { SKIP_COST, TRADE_COST } from '../shared/game';
import { clockCaseMove } from './clockMoves';
import { fairStep, toPlacing, withEndMoves } from './endMoves';
import { latestGame, move, queueIds, type Sent, type SimCommand } from './harness';
import { endsWindowEarly, revealGivesCardOnce } from './reveals';
import { tokensChangedOnly, tokensOf, verdictChange } from './tokenRules';
import {
  activeId,
  actorsOf,
  answerOf,
  positionChange,
  positionOf,
  mayChoosePosition,
  nextChange,
  selectionOf,
  sendAs,
  sendPosition,
} from './turnMoves';

const runningTable = (state: GameState): Table | undefined =>
  state.phase === 'playing' && !state.table.paused ? state.table : undefined;

const chooseJoinedPlayer = <T extends { playerId: string }>(
  joinedPlayers: readonly T[],
  index: number,
  may: (player: T) => boolean,
  able: boolean,
): T | undefined => {
  const pool = able ? joinedPlayers.filter(may) : joinedPlayers;

  return pool.length ? pool[index % pool.length] : undefined;
};

const skipChange =
  (playerId: string): NonNullable<Sent['changes']> =>
  (before, after) => {
    const [was, now] = [before.table, after.table];

    if (!was || !now) {
      throw new Error('no table');
    }

    tokensChangedOnly(before, after, playerId, tokensOf(before, playerId) - SKIP_COST);

    if (!now.droppedCards.some(({ spotifyId }) => spotifyId === was.turn.card.spotifyId)) {
      throw new Error('the skipped song is not a Dropped card');
    }

    if (now.droppedCards.length !== was.droppedCards.length + 1) {
      throw new Error('the Dropped cards did not grow by one');
    }

    if (now.turn.card.spotifyId !== was.deck[0]?.spotifyId) {
      throw new Error('the new song is not the top card of the deck');
    }

    if (queueIds(now).length !== queueIds(was).length - 1) {
      throw new Error('the deck did not lose one card');
    }

    const { turn } = now;

    if (turn.playerId !== was.turn.playerId || turn.step !== 'placing' || turn.position !== null || turn.answer) {
      throw new Error(
        `the new turn is ${turn.playerId} in ${turn.step}, position ${turn.position}, answer ${!!turn.answer}`,
      );
    }
  };

const skipMove = fc.record({ player: fc.nat(), able: fc.boolean() }).map(({ player, able }): SimCommand => {
  const once = skipOnce(player, able);

  return able
    ? {
        check: () => true,
        run: async (model, sim) => {
          for (const part of [toPlacing, once]) {
            await part.run(model, sim);
          }
        },
        toString: () => once.toString(),
      }
    : once;
});

const skipOnce = (player: number, able: boolean): SimCommand =>
  move(`skip(player=${player}${able ? ', able' : ''})`, async (sim, state) => {
    const table = runningTable(state);
    const may = ({ playerId }: { playerId: string }): boolean =>
      !!table &&
      table.turn.playerId === playerId &&
      table.turn.step === 'placing' &&
      tokensOf(state, playerId) >= SKIP_COST &&
      table.deck.length > 0;
    const who = chooseJoinedPlayer(sim.joinedPlayers, player, may, able);

    if (!who) {
      return null;
    }

    const res = await sendAs(sim, state, who.playerId, 'skip');

    return { res, expect: may(who) ? 'ok' : 'refused', changes: skipChange(who.playerId) } satisfies Sent;
  });

/**
 * The deck loses the card that the player gets, and the song of the turn does not change. The turn does not change
 * either, except when the trade leaves nobody who can steal: then the window ends.
 */
export const tradeChange =
  (playerId: string): NonNullable<Sent['changes']> =>
  (before, after) => {
    const card = before.table?.deck[0];
    const [was, now] = [
      before.players.find(({ id }) => id === playerId),
      after.players.find(({ id }) => id === playerId),
    ];

    if (!card || !was || !now) {
      throw new Error('no card to trade');
    }

    const traded: GameState = {
      ...before,
      players: before.players.map((player) =>
        player.id === playerId
          ? {
              ...player,
              tokens: player.tokens - TRADE_COST,
              timeline: [...player.timeline, card].sort((a, b) => a.year - b.year),
            }
          : player,
      ),
    };

    if (!after.table || !before.table || queueIds(after.table).length !== queueIds(before.table).length - 1) {
      throw new Error('the deck did not lose one card');
    }

    if (after.table.turn.card.spotifyId !== before.table.turn.card.spotifyId) {
      throw new Error('a trade changed the song');
    }

    if (endsWindowEarly(traded, after, 'trade')) {
      return;
    }

    tokensChangedOnly(before, after, playerId, was.tokens - TRADE_COST);

    if (
      now.timeline.length !== was.timeline.length + 1 ||
      !now.timeline.some(({ spotifyId }) => spotifyId === card.spotifyId)
    ) {
      throw new Error(`the top card of the deck is not on the timeline of ${playerId}`);
    }

    for (const player of before.players.filter(({ id }) => id !== playerId)) {
      if (after.players.find(({ id }) => id === player.id)?.timeline.length !== player.timeline.length) {
        throw new Error(`the timeline of ${player.id} changed`);
      }
    }

    const [turnWas, turn] = [before.table.turn, after.table.turn];

    if (
      turn.step !== turnWas.step ||
      turn.position !== turnWas.position ||
      selectionOf(after) !== selectionOf(before) ||
      turn.ask !== turnWas.ask ||
      turn.clock?.name !== turnWas.clock?.name
    ) {
      throw new Error('a trade changed the turn');
    }
  };

/** Trades that the active player had the tokens for: refused in the first three steps, accepted in `revealed`. */
export const activeTradeCounts = { selection: 0, answerStep: 0, stealWindow: 0, revealed: 0 };

export const resetActiveTradeCounts = (): void => {
  Object.assign(activeTradeCounts, { selection: 0, answerStep: 0, stealWindow: 0, revealed: 0 });
};

const activeTradeStepOf = ({ table }: GameState): keyof typeof activeTradeCounts => {
  if (table?.turn.step === 'stealing') {
    return 'stealWindow';
  }

  return table?.turn.position === null ? 'selection' : 'answerStep';
};

const canPayForTrade = (state: GameState, playerId: string): boolean => {
  const table = runningTable(state);

  return !!table && table.deck.length > 0 && tokensOf(state, playerId) >= TRADE_COST;
};

/** The active player may trade only after the reveal: their timeline must not change before it. */
export const mayTrade = (state: GameState, playerId: string): boolean =>
  canPayForTrade(state, playerId) && (activeId(state) !== playerId || state.table?.turn.step === 'revealed');

/** `able`: looks for a player who may trade. The others are raw. */
export const trade = (player: number, able: boolean): SimCommand =>
  move(`trade(player=${player}${able ? ', able' : ''})`, async (sim, state) => {
    const who = chooseJoinedPlayer(actorsOf(sim, state), player, ({ playerId }) => mayTrade(state, playerId), able);

    if (!who) {
      return null;
    }

    const res = await sendAs(sim, state, who.playerId, 'trade');

    return {
      res,
      expect: mayTrade(state, who.playerId) ? 'ok' : 'refused',
      changes: tradeChange(who.playerId),
    } satisfies Sent;
  });
const tradeMove = fc.record({ player: fc.nat(), able: fc.boolean() }).map(({ player, able }) => trade(player, able));

const refusedActiveTrade = move('trade(active, before the reveal)', async (sim, state) => {
  const res = await sendAs(sim, state, activeId(state), 'trade');
  const text = await res.clone().text();

  if (res.ok || !text.includes('not-revealed')) {
    throw new Error(`the trade of the active player before the reveal got ${res.status} ${text}`);
  }

  activeTradeCounts[activeTradeStepOf(state)] += 1;

  return { res, expect: 'refused' } satisfies Sent;
});

const acceptedActiveTrade = move('trade(active)', async (sim, state) => {
  const id = activeId(state);
  const res = await sendAs(sim, state, id, 'trade');
  activeTradeCounts.revealed += 1;

  return { res, expect: 'ok', changes: tradeChange(id) } satisfies Sent;
});

const confirmActive = move('confirm(active)', async (sim, state) => {
  const position = positionOf(state, 'right');
  const res = await sendPosition(sim, state, 'confirm', { position });

  return { res, expect: 'ok', changes: positionChange('confirm', position) } satisfies Sent;
});

const MAX_ACTIVE_TRADE_STEPS = 40;

const activeTrade = (confirmed: boolean): SimCommand => ({
  check: () => true,
  run: async (model, sim) => {
    let wasRefused = false;

    for (let i = 0; i < MAX_ACTIVE_TRADE_STEPS; i += 1) {
      const state = await latestGame(sim);

      if (state.phase !== 'playing') {
        return;
      }

      const { turn } = state.table;

      const canPay = canPayForTrade(state, turn.playerId);

      if (canPay && turn.step === 'revealed' && wasRefused) {
        await acceptedActiveTrade.run(model, sim);

        return;
      }

      if (canPay && turn.step !== 'revealed') {
        if (confirmed && turn.step === 'placing' && turn.position === null) {
          await confirmActive.run(model, sim);
        }

        await refusedActiveTrade.run(model, sim);
        wasRefused = true;
      }

      await fairStep('first', true).run(model, sim);
    }
  },
  toString: () => `activeTrade(${confirmed ? 'answer step' : 'Selection'})`,
});

const verdictMove = fc
  .record({ accepted: fc.constantFrom(true, true, true, false), stale: fc.boolean(), able: fc.boolean() })
  .map(({ accepted, stale, able }) =>
    move(`verdict(${accepted ? '+1' : 'no'}${stale ? ', stale' : ''}${able ? ', able' : ''})`, async (sim, state) => {
      const { table } = state;
      const verdict =
        state.phase === 'playing' && state.table.turn.step === 'revealed' && state.table.turn.answer?.verdict;
      const open = verdict === 'pending' || (verdict === 'none' && accepted);
      const turnId = table && !stale ? table.turn.id : 'old';

      if (able && !open) {
        return null;
      }

      const res = await sim.send('/host/game/verdict', { accepted, turnId });

      return { res, expect: open && !stale ? 'ok' : 'refused', changes: verdictChange(accepted) } satisfies Sent;
    }),
  );

const playOnMove = fc
  .record({
    position: fc.oneof(
      { arbitrary: fc.constant('right' as const), weight: 1 },
      { arbitrary: fc.nat({ max: 20 }), weight: 2 },
    ),
    answer: fc.constantFrom<'right' | 'wrong' | 'empty'>('right', 'right', 'right', 'wrong', 'empty'),
    accepted: fc.boolean(),
  })
  .map(({ position: choice, answer, accepted }) =>
    move(`playOn(position=${choice}, answer=${answer}, ${accepted ? '+1' : 'no'})`, async (sim, state) => {
      const table = runningTable(state);

      if (!table) {
        return null;
      }

      const { turn } = table;

      if (turn.step === 'placing') {
        const position = positionOf(state, choice);

        if (!mayChoosePosition(state, position)) {
          return null;
        }

        const res = await sendPosition(sim, state, 'answer', { position, ...answerOf(state, answer) });

        return { res, expect: 'ok', kind: 'answer', changes: positionChange('answer', position) } satisfies Sent;
      }

      if (turn.step === 'stealing') {
        if (turn.thief?.selecting || !(await sim.clockRunsOut())) {
          return null;
        }

        return { expect: 'ok', kind: 'stealWindowEnds', changes: revealGivesCardOnce } satisfies Sent;
      }

      if (turn.answer?.verdict === 'pending') {
        const res = await sim.send('/host/game/verdict', { accepted, turnId: turn.id });

        return { res, expect: 'ok', kind: 'verdict', changes: verdictChange(accepted) } satisfies Sent;
      }

      if (!table.order.length && !table.turnSkip.length) {
        return null;
      }

      return { res: await sim.send('/host/game/next'), expect: 'ok', kind: 'next', changes: nextChange } satisfies Sent;
    }),
  );

export const tokenMoves: fc.Arbitrary<SimCommand>[] = [playOnMove, withEndMoves(playOnMove), verdictMove];
export const rareTokenMoves: fc.Arbitrary<SimCommand>[] = [
  fc.oneof(skipMove, skipMove, tradeMove, fc.boolean().map(activeTrade), clockCaseMove),
];
