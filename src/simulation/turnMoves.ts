import fc from 'fast-check';

import type { GameState } from '../server/game/state';
import { move, type Sent, type Sim, type SimCommand } from './harness';

type PositionChoice = 'right' | number;
type AnswerChoice = 'right' | 'wrong' | 'empty';
export type PositionAction = 'select' | 'pick' | 'lock-in';

const positionArb: fc.Arbitrary<PositionChoice> = fc.oneof(
  { arbitrary: fc.constant('right' as const), weight: 1 },
  { arbitrary: fc.nat({ max: 20 }), weight: 2 },
);
const answerArb = fc.constantFrom<AnswerChoice>('right', 'wrong', 'empty');
const actionArb = fc.constantFrom<PositionAction>('select', 'pick', 'lock-in', 'lock-in');
const WRONG_ANSWER = { title: 'Zła piosenka', artist: 'Nikt' };

export type PlayerRoute = 'select' | 'pick' | 'lock-in' | 'ask' | 'claim' | 'pass' | 'steal' | 'skip' | 'trade';

const PHONE_ROUTES: Record<PlayerRoute, string> = {
  select: '/player/select',
  pick: '/player/pick',
  'lock-in': '/player/lock-in',
  ask: '/player/ask',
  claim: '/player/steal/claim',
  pass: '/player/steal/pass',
  steal: '/player/steal',
  skip: '/player/skip',
  trade: '/player/trade',
};
const HOST_ROUTES: Partial<Record<PlayerRoute, string>> = {
  pick: '/host/game/host-play/pick',
  'lock-in': '/host/game/host-play/lock-in',
  claim: '/host/game/host-play/steal/claim',
  steal: '/host/game/host-play/steal',
  trade: '/host/game/host-play/trade',
};

export const hostPlayCounts: Record<string, number> = {};

export const resetHostPlayCounts = (): void => {
  for (const route of Object.keys(HOST_ROUTES)) {
    hostPlayCounts[route] = 0;
  }
};

resetHostPlayCounts();

export const canSendAs = (sim: Sim, playerId: string, route: PlayerRoute): boolean =>
  sim.joinedPlayers.some((joinedPlayer) => joinedPlayer.playerId === playerId) || route in HOST_ROUTES;

export const sendByHost = async (
  sim: Sim,
  state: GameState,
  playerId: string,
  route: PlayerRoute,
  body: object = {},
): Promise<Response> => {
  const hostRoute = HOST_ROUTES[route];

  if (!hostRoute) {
    throw new Error(`simulator: the host has no ${route} for a Phoneless player`);
  }

  const turnId = state.table?.turn.id ?? '';
  const res = await sim.send(hostRoute, { turnId, playerId, ...body });

  if (res.ok) {
    hostPlayCounts[route] += 1;
  }

  return res;
};

export const sendAs = async (
  sim: Sim,
  state: GameState,
  playerId: string,
  route: PlayerRoute,
  body: object = {},
): Promise<Response> => {
  const joinedPlayer = sim.joinedPlayers.find((other) => other.playerId === playerId);

  return joinedPlayer
    ? sim.send(PHONE_ROUTES[route], body, joinedPlayer.playerKey)
    : sendByHost(sim, state, playerId, route, body);
};

export const actorsOf = (sim: Sim, state: GameState): { playerId: string }[] => [
  ...state.players.filter(({ phone }) => !phone).map(({ id }) => ({ playerId: id })),
  ...sim.joinedPlayers,
];

/** The turn keeps the id when the host removed that player and nobody was left. */
export const activeId = (state: GameState): string => state.table?.turn.playerId ?? '';

export const activeTimeline = (state: GameState) =>
  state.players.find(({ id }) => id === state.table?.turn.playerId)?.timeline ?? [];

export const positionOf = (state: GameState, choice: PositionChoice): number => {
  const timeline = activeTimeline(state);

  if (choice !== 'right') {
    return choice % (timeline.length + 2);
  }

  const year = state.table?.turn.card.year ?? 0;

  return timeline.filter((card) => card.year <= year).length;
};

export const mayChoosePosition = (state: GameState, position: number): boolean => {
  const table = state.phase === 'playing' ? state.table : null;

  return !!table && !table.paused && table.turn.step === 'placing' && position <= activeTimeline(state).length;
};

export const answerOf = (state: GameState, choice: AnswerChoice): { title?: string; artist?: string } => {
  const card = state.table?.turn.card;

  if (choice === 'right' && card) {
    return { title: card.title, artist: card.artist };
  }

  return choice === 'wrong' ? WRONG_ANSWER : {};
};

export const sendPosition = (sim: Sim, state: GameState, action: PositionAction, body: object): Promise<Response> =>
  sendAs(sim, state, activeId(state), action, body);

/** After a lock-in the turn leaves the placing step for a steal window or a reveal: `stealWindowOpens` checks which one. */
export const positionChange =
  (action: PositionAction, position: number): NonNullable<Sent['changes']> =>
  (_before, { table }) => {
    const turn = table?.turn;

    if (action === 'select' && turn?.selected !== position) {
      throw new Error(`selected is ${turn?.selected}, not ${position}`);
    }

    if (action === 'pick' && (turn?.position !== position || turn.step !== 'placing')) {
      throw new Error(`position is ${turn?.position} in step ${turn?.step}, not ${position} in placing`);
    }

    const opened = turn?.step === 'stealing' || (turn?.step === 'revealed' && !!turn.outcome);

    if (action === 'lock-in' && (!opened || turn?.position !== position)) {
      throw new Error(
        `step is ${turn?.step} with position ${turn?.position} and outcome ${turn?.outcome}, not locked on ${position}`,
      );
    }
  };

const positionMove = fc
  .record({ action: actionArb, position: positionArb, answer: answerArb })
  .map(({ action, position: choice, answer }) =>
    move(`${action}(position=${choice}${action === 'lock-in' ? `, answer=${answer}` : ''})`, async (sim, state) => {
      const position = positionOf(state, choice);
      const body = action === 'lock-in' ? { gap: position, ...answerOf(state, answer) } : { gap: position };

      if (!canSendAs(sim, activeId(state), action)) {
        return null;
      }

      const res = await sendPosition(sim, state, action, body);

      return {
        res,
        expect: mayChoosePosition(state, position) ? 'ok' : 'refused',
        changes: positionChange(action, position),
      } satisfies Sent;
    }),
  );

export const mayAsk = (state: GameState, playerId: string): boolean => {
  const table = state.phase === 'playing' ? state.table : null;
  const turn = table?.turn;

  return !!turn && !table.paused && turn.playerId === playerId && turn.step === 'placing' && turn.ask === 'open';
};

/** NIE locks in the selected position (after "Wróć" it may differ from the picked one) with no answer and no token. */
export const askChange =
  (knows: boolean): NonNullable<Sent['changes']> =>
  (before, after) => {
    const [was, now] = [before.table?.turn, after.table?.turn];

    if (knows) {
      if (now?.ask !== 'yes' || now.step !== 'placing' || now.clock?.name !== 'answerStep') {
        throw new Error(`TAK left the ask ${now?.ask} in step ${now?.step} with the clock ${now?.clock?.name}`);
      }

      return;
    }

    const locked = was?.selected ?? was?.position;
    const answer = now?.answer;

    if (now?.ask !== 'no' || now.step === 'placing' || now.position !== locked) {
      throw new Error(
        `NIE left the ask ${now?.ask} in step ${now?.step} with position ${now?.position}, not locked on ${locked}`,
      );
    }

    if (answer?.title !== '' || answer.artist !== '' || answer.verdict !== 'none' || answer.tokenGranted) {
      throw new Error(`NIE left the answer ${JSON.stringify(answer)}, not an empty one with no token`);
    }
  };

const pickFirst = move(
  'pick',
  async (sim, state) => {
    const position = positionOf(state, 'right');
    const joinedPlayer = sim.joinedPlayers.some(({ playerId }) => playerId === activeId(state));

    if (!joinedPlayer || !mayChoosePosition(state, position) || state.table?.turn.position !== null) {
      return null;
    }

    return {
      res: await sendPosition(sim, state, 'pick', { gap: position }),
      expect: 'ok',
      changes: positionChange('pick', position),
    };
  },
  true,
);

const askMove = fc
  .record({ knows: fc.boolean(), other: fc.oneof({ arbitrary: fc.constant(false), weight: 4 }, fc.constant(true)) })
  .map(({ knows, other }): SimCommand => ({
    check: () => true,
    run: async (model, sim) => {
      for (const part of [pickFirst, answerAsk(knows, other)]) {
        await part.run(model, sim);
      }
    },
    toString: () => `ask(${knows ? 'yes' : 'no'}${other ? ', other' : ''})`,
  }));

export const answerAsk = (knows: boolean, other = false, quick = false): SimCommand =>
  move(
    `${knows ? 'askYes' : 'askNo'}${other ? '(other)' : ''}`,
    async (sim, state) => {
      const active = activeId(state);
      const joinedPlayer = other
        ? sim.joinedPlayers.find(({ playerId }) => playerId !== active)
        : sim.joinedPlayers.find(({ playerId }) => playerId === active);

      if (!joinedPlayer) {
        return null;
      }

      const res = await sendAs(sim, state, joinedPlayer.playerId, 'ask', { knows });

      return {
        res,
        expect: mayAsk(state, joinedPlayer.playerId) ? 'ok' : 'refused',
        changes: askChange(knows),
      } satisfies Sent;
    },
    quick,
  );

const outOfTurnMove = fc
  .record({ player: fc.nat(), action: actionArb, position: fc.nat({ max: 5 }) })
  .map(({ player, action, position }) =>
    move(`outOfTurn(player=${player}, ${action}, position=${position})`, async (sim, state) => {
      const others = sim.joinedPlayers.filter(({ playerId }) => playerId !== state.table?.turn.playerId);

      if (!others.length) {
        return null;
      }

      const res = await sim.send(`/player/${action}`, { gap: position }, others[player % others.length].playerKey);

      return { res, expect: 'refused' } satisfies Sent;
    }),
  );

export const nextChange = (before: GameState, after: GameState): void => {
  if (after.phase === 'ended') {
    return;
  }

  const { turn } = after.table ?? {};

  if (turn?.card.spotifyId === before.table?.turn.card.spotifyId || turn?.step !== 'placing') {
    throw new Error(`the turn is still ${turn?.card.spotifyId} in step ${turn?.step}, not a new card to place`);
  }
};

const nextMove = fc.constant(
  move('next', async (sim, state) => {
    const revealed = state.phase === 'playing' && !state.table?.paused && state.table?.turn.step === 'revealed';
    const { table } = state;
    const nobody = !!table && !table.order.length && !table.turnSkip.length;

    if (revealed && nobody && table.tieBreak) {
      return null;
    }

    const waits = nobody && table.deck.length > 0;

    return {
      res: await sim.send('/host/game/next'),
      expect: revealed && !waits ? 'ok' : 'refused',
      changes: nextChange,
    };
  }),
);

const stepOf = ({ phase, table }: GameState): string =>
  `${phase}/${table?.turn.card.spotifyId}/${table?.turn.step}/${table?.turn.clock?.name}`;

export const clockCounts = { gapPickSelected: 0, gapPickEmpty: 0, askTimeout: 0, titleOtherPosition: 0 };

export const resetClockCounts = (): void => {
  Object.assign(clockCounts, { gapPickSelected: 0, gapPickEmpty: 0, askTimeout: 0, titleOtherPosition: 0 });
};

const clockRuleHolds = (before: GameState, after: GameState): void => {
  const [was, now] = [before.table?.turn, after.table?.turn];

  if (!was || !now) {
    throw new Error('a clock ran out with no turn');
  }

  if (was.clock?.name === 'gapPick' && was.selected !== null) {
    clockCounts.gapPickSelected += 1;
    const phone = before.players.find(({ id }) => id === was.playerId)?.phone;

    if (now.position !== was.selected || now.step !== 'placing' || now.clock?.name !== (phone ? 'ask' : 'answerStep')) {
      throw new Error(
        `the gap pick ran out with the position ${was.selected} selected: position ${now.position}, step ${now.step}, clock ${now.clock?.name}`,
      );
    }
  } else if (was.clock?.name === 'gapPick') {
    clockCounts.gapPickEmpty += 1;
    const dropped = after.table?.droppedCards.length === (before.table?.droppedCards.length ?? 0) + 1;

    if (now.step !== 'revealed' || now.outcome !== 'timeout' || now.position !== null || !dropped) {
      throw new Error(`the gap pick ran out with nothing selected: step ${now.step}, outcome ${now.outcome}`);
    }
  } else if (was.clock?.name === 'ask') {
    clockCounts.askTimeout += 1;
    askChange(false)(before, after);
  } else if (was.clock?.name === 'answerStep') {
    const locked = was.selected ?? was.position;

    if (locked !== was.position) {
      clockCounts.titleOtherPosition += 1;
    }

    if (now.position !== locked || now.answer?.title !== '' || now.answer.artist !== '') {
      throw new Error(
        `the Answer step ran out with the position ${locked}: locked ${now.position}, answer ${JSON.stringify(now.answer)}`,
      );
    }
  }
};

export const clockRuns = move('clockRunsOut', async (sim, state) => {
  if (state.table?.turn.step === 'stealing') {
    return null;
  }

  if (!(await sim.clockRunsOut())) {
    return null;
  }

  return {
    expect: 'ok',
    changes: (_before, after) => {
      if (stepOf(after) === stepOf(state)) {
        throw new Error(`the clock ran out and nothing changed: ${stepOf(after)}`);
      }

      clockRuleHolds(state, after);
    },
  } satisfies Sent;
});
const clockMove = fc.constant(clockRuns);

export const turnMoves: fc.Arbitrary<SimCommand>[] = [
  positionMove,
  positionMove,
  positionMove,
  askMove,
  askMove,
  outOfTurnMove,
  nextMove,
  clockMove,
];
