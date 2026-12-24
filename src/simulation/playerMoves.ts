import fc from 'fast-check';

import type { GameState } from '../server/game/state';
import type { JoinedPlayer } from '../shared/game';
import { toPlacing, fairStep } from './endMoves';
import { move, type Sent, type SimCommand } from './harness';
import { countPlayerCase, guestName, joinChange, mayJoin } from './playerRules';
import { removeChange } from './removalRules';
import { claim, thiefConfirmsSelection, wrongAnswer } from './stealMoves';
import { mayTrade, tradeChange } from './tokenMoves';
import {
  activeId,
  answerOf,
  positionChange,
  positionOf,
  mayChoosePosition,
  pressNext,
  sendAs,
  sendByHost,
  sendPosition,
  type PlayerRoute,
} from './turnMoves';

type JoinKind = 'phone' | 'phoneless';

export const joining = (kind: JoinKind): SimCommand =>
  move(`join(${kind})`, async (sim, state) => {
    const phone = kind === 'phone';
    const songsForNextGameRunOut = state.players.length + 2 > sim.cards.size;

    if (songsForNextGameRunOut) {
      return null;
    }

    const name = guestName(sim);
    const res = await (phone ? sim.send('/join', { name }) : sim.send('/host/players', { name }));

    if (phone && res.ok) {
      sim.joinedPlayers.push(JSON.parse(await res.clone().text()) as JoinedPlayer);
    }

    return { res, expect: mayJoin(state) ? 'ok' : 'refused', changes: joinChange(phone) } satisfies Sent;
  });
const joinKind = fc.boolean().map((isPhone): JoinKind => (isPhone ? 'phone' : 'phoneless'));
const joinMove = joinKind.map(joining);

export const removal = (label: string, whoOf: (state: GameState) => string): SimCommand =>
  move(label, async (sim, state) => {
    const id = whoOf(state);
    const res = await sim.send(`/host/players/${id}`, {}, undefined, 'DELETE');
    const may = state.phase !== 'ended' && state.players.some((player) => player.id === id);

    return { res, expect: may ? 'ok' : 'refused', changes: removeChange(id) } satisfies Sent;
  });

const removeMove = fc
  .record({ who: fc.constantFrom('active', 'active', 'other', 'other', 'other', 'gone'), index: fc.nat() })
  .map(({ who, index }) =>
    removal(`remove(${who === 'other' ? `player=${index}` : who})`, (state) => {
      if (who === 'active') {
        return activeId(state);
      }

      if (who === 'gone') {
        return state.removed[0]?.id ?? 'nobody';
      }

      return state.players[index % (state.players.length || 1)]?.id ?? 'nobody';
    }),
  );

const REMOVED_ROUTES: PlayerRoute[] = ['select', 'confirm', 'answer', 'claim', 'selectSteal', 'steal', 'skip', 'trade'];

const removedPhoneMove = fc.constantFrom(...REMOVED_ROUTES).map((route) =>
  move(`removedPhone(${route})`, async (sim, state) => {
    const gone = sim.joinedPlayers.filter(({ playerId }) => !state.players.some(({ id }) => id === playerId));

    if (!gone.length) {
      return null;
    }

    const res = await sendAs(sim, state, gone[0].playerId, route, { position: 0 });
    const text = await res.clone().text();

    if (res.ok || !text.includes('no-player-key')) {
      throw new Error(`a removed phone got ${res.status} ${text}`);
    }

    return { res, expect: 'refused' } satisfies Sent;
  }),
);

const hostForPhoneMove = fc
  .record({ route: fc.constantFrom<PlayerRoute>('confirm', 'answer', 'claim', 'steal', 'trade'), index: fc.nat() })
  .map(({ route, index }) =>
    move(`hostForPhone(${route})`, async (sim, state) => {
      const phones = state.players.filter(({ phone }) => phone);
      const active = state.players.find(({ id }) => id === activeId(state));
      const activeWithPhone = active?.phone ? active : undefined;
      const who = route === 'confirm' || route === 'answer' ? activeWithPhone : phones[index % (phones.length || 1)];

      if (!who || state.phase !== 'playing' || !state.table) {
        return null;
      }

      const res = await sendByHost(sim, state, who.id, route, { position: 0 });
      const text = await res.clone().text();

      if (res.ok || !text.includes('has-phone')) {
        throw new Error(`the host played for a phone: ${res.status} ${text}`);
      }

      return { res, expect: 'refused' } satisfies Sent;
    }),
  );

const removeWho = (label: string, whoOf: (state: GameState) => string | undefined): SimCommand =>
  removal(label, (state) => whoOf(state) ?? 'nobody');

/**
 * Random moves seldom make a window with a thief. Removing the active player gives the thief the token back; removing
 * the thief takes their player away with the steal.
 */
export const windowRemoval = (who: 'active' | 'thief', selection: 'none' | 'wrong' | 'right'): SimCommand => ({
  check: () => true,
  run: async (model, sim) => {
    for (const part of [
      toPlacing,
      wrongAnswer(selection === 'wrong' ? 2 : 1),
      claim(0, true),
      ...(selection === 'none' ? [] : [thiefConfirmsSelection(selection === 'right')]),
    ]) {
      await part.run(model, sim);
    }

    await removeWho(`remove(${who} in the window)`, (state) =>
      who === 'active' ? activeId(state) : state.table?.turn.thief?.playerId,
    ).run(model, sim);
  },
  toString: () => `removeInWindow(${who}${selection === 'none' ? '' : ', confirmed'})`,
});

export const everybodyLeaves: SimCommand = {
  check: () => true,
  run: async (model, sim) => {
    const first = await sim.game();

    if (first.phase !== 'playing' || !first.table) {
      return;
    }

    for (let state = first; state.phase === 'playing' && state.players.length; state = await sim.game()) {
      const other = state.players.find(({ id }) => id !== activeId(state));
      await removeWho('remove(everybody)', () => other?.id ?? activeId(state)).run(model, sim);
    }

    const left = await sim.game();

    if (left.phase !== 'playing' || left.players.length) {
      return;
    }

    await pressNext.run(model, sim);
    await fairStep('none').run(model, sim);
    await fairStep('none').run(model, sim);
    const now = await sim.game();

    if (now.phase === 'playing' && now.table?.turn.step === 'placing' && now.players.length === 1) {
      countPlayerCase('everybodyThenAdd');
    }
  },
  toString: () => 'removeEverybody',
};

const MAX_TRADE_STEPS = 60;

const rightAnswer = move('rightAnswer', async (sim, state) => {
  const position = positionOf(state, 'right');

  if (!mayChoosePosition(state, position)) {
    return null;
  }

  const res = await sendPosition(sim, state, 'answer', { position, ...answerOf(state, 'right') });

  return { res, expect: 'ok', changes: positionChange('answer', position) } satisfies Sent;
});

const rightConfirm = move('confirm(host)', async (sim, state) => {
  const position = positionOf(state, 'right');

  if (!mayChoosePosition(state, position) || state.table?.turn.position !== null) {
    return null;
  }

  const res = await sendPosition(sim, state, 'confirm', { position });

  return { res, expect: 'ok', changes: positionChange('confirm', position) } satisfies Sent;
});

const hostTrade: SimCommand = {
  check: () => true,
  run: async (model, sim) => {
    if ((await sim.game()).players.every(({ phone }) => phone)) {
      await joining('phoneless').run(model, sim);
    }

    for (let i = 0; i < MAX_TRADE_STEPS; i += 1) {
      const state = await sim.game();
      const guest = state.players.find(({ phone, id }) => !phone && mayTrade(state, id));

      if (state.phase !== 'playing' || !state.table || !state.players.some(({ phone }) => !phone)) {
        return;
      }

      if (guest) {
        await move('trade(host)', async (s, now) => {
          const res = await sendAs(s, now, guest.id, 'trade');

          return { res, expect: 'ok', changes: tradeChange(guest.id) } satisfies Sent;
        }).run(model, sim);

        return;
      }

      const active = state.players.find(({ id }) => id === activeId(state));

      if (active && !active.phone && state.table.turn.step === 'placing' && !state.table.paused) {
        await rightConfirm.run(model, sim);
        await rightAnswer.run(model, sim);
      } else {
        await fairStep('none', true).run(model, sim);
      }
    }
  },
  toString: () => 'hostTrade',
};

const MAX_ROUND_STEPS = 60;

const turnSkipJoinRound = (kind: JoinKind): SimCommand => ({
  check: () => true,
  run: async (model, sim) => {
    const first = await sim.game();

    if (first.phase !== 'playing' || !first.table) {
      return;
    }

    const { round } = first.table;
    await joining(kind).run(model, sim);

    for (let i = 0; i < MAX_ROUND_STEPS; i += 1) {
      const state = await sim.game();

      if (state.phase !== 'playing' || (state.table?.round ?? round) > round) {
        return;
      }

      await fairStep('none', true).run(model, sim);
    }
  },
  toString: () => `turnSkipJoinRound(${kind})`,
});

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
    { arbitrary: joinKind.map(turnSkipJoinRound), weight: 1 },
  ),
];
