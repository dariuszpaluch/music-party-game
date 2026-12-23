import { rm } from 'fs/promises';

import type { GameState } from '../server/game/state';
import { tvView } from '../server/game/views';
import { DEFAULT_SETTINGS } from '../shared/game';
import { HOST_ACTIONS, type HostActionName, type HostActionRow } from '../shared/hostActions';
import { fairStep } from './endMoves';
import { startSim, type Sim } from './harness';
import { unchanged } from './pauseRules';
import { claim, wrongAnswer } from './stealMoves';
import { thiefIdOf } from './stealRules';
import { SMALL_COLLECTIONS, writeTestCollections } from './testCollections';
import { activeId } from './turnMoves';

const MAX_STEPS = 40;

type Case = {
  /** Brings a new game to a step in which the action is possible. */
  reach: (sim: Sim) => Promise<void>;
  data?: (state: GameState) => object;
  playerId?: (state: GameState) => string;
  /** The code of a running game, for an action that only the Lobby takes. */
  refusedInAGame?: string;
};

const playUntil = async (sim: Sim, isReady: (state: GameState) => boolean): Promise<void> => {
  for (let step = 0; step < MAX_STEPS; step += 1) {
    if (isReady(await sim.game())) {
      return;
    }

    await fairStep('none').run({}, sim);
  }

  throw new Error('the game did not get there');
};

const isPhonelessTurn = (state: GameState): boolean =>
  state.players.some(({ id, phone }) => !phone && id === activeId(state));

const placing = (sim: Sim): Promise<void> =>
  playUntil(sim, (state) => isPhonelessTurn(state) && state.table?.turn.step === 'placing');

const stealWindow = async (sim: Sim): Promise<void> => {
  await placing(sim);
  await wrongAnswer(1).run({}, sim);
};

const thiefSelects = async (sim: Sim): Promise<void> => {
  await stealWindow(sim);
  await claim(0, true).run({}, sim);
};

const openVerdict = (sim: Sim): Promise<void> =>
  playUntil(sim, (state) => {
    const turn = state.table?.turn;

    return isPhonelessTurn(state) && turn?.step === 'revealed' && turn.answer?.verdict === 'pending';
  });

const enoughTokensToTrade = async (sim: Sim): Promise<void> => {
  await openVerdict(sim);
  const { table } = await sim.game();
  await sim.send('/host/game/verdict', { turnId: table?.turn.id, accepted: true });
};

const phonelessThief = (state: GameState): string =>
  state.players.find(({ id, phone }) => !phone && id !== activeId(state))?.id ?? '';

const CASES: Record<HostActionName, Case> = {
  next: { reach: openVerdict },
  stopAutoAdvance: { reach: openVerdict },
  verdict: { reach: openVerdict, data: () => ({ accepted: true }) },
  omitSong: { reach: placing },
  repeatTurn: { reach: placing },
  hostConfirm: { reach: placing, data: () => ({ position: 0 }) },
  hostAnswer: { reach: placing, data: () => ({ position: 0 }) },
  hostClaimSteal: { reach: stealWindow, playerId: phonelessThief },
  hostConfirmSteal: {
    reach: thiefSelects,
    playerId: (state) => thiefIdOf(state) ?? '',
    data: ({ table }) => ({ position: table?.turn.position === 0 ? 1 : 0 }),
  },
  hostCloseStealWindow: { reach: stealWindow },
  hostTrade: { reach: enoughTokensToTrade, playerId: activeId },
  startGame: { reach: placing, refusedInAGame: 'already-started' },
  endGame: { reach: placing },
  pause: { reach: placing },
  resume: { reach: placing },
  undo: { reach: stealWindow, data: (state) => tvView(state).undo ?? {} },
  seek: { reach: placing },
  replaySong: { reach: placing },
  retry: { reach: placing },
  changeTarget: { reach: placing, data: () => ({ target: 12 }), refusedInAGame: 'already-started' },
  changeSettings: { reach: placing, data: () => ({ times: DEFAULT_SETTINGS.times }) },
  addPlayer: { reach: placing, data: () => ({ name: 'Babcia' }) },
  removePlayer: { reach: placing, playerId: phonelessThief },
};

const requestOf = (name: HostActionName, state: GameState): ((sim: Sim) => Promise<string>) => {
  const { method = 'post', address }: HostActionRow = HOST_ACTIONS[name];
  const { data, playerId } = CASES[name];
  const id = playerId?.(state);
  const body = { turnId: state.table?.turn.id, playerId: id, ...data?.(state) };

  return async (sim) => {
    const res = await sim.send(
      `/host${address.replace(':playerId', id ?? '')}`,
      body,
      undefined,
      method === 'delete' ? 'DELETE' : 'POST',
    );
    const text = await res.text();

    return res.ok ? 'accepted' : (JSON.parse(text) as { error: string }).error;
  };
};

let collectionsDir: string;
beforeAll(async () => {
  collectionsDir = await writeTestCollections();
});
afterAll(() => rm(collectionsDir, { recursive: true, force: true }));

describe('a host action in a paused game', () => {
  let sim: Sim;
  beforeEach(async () => {
    sim = await startSim(
      { players: 1, phoneless: 2, target: 10, collections: ['sim-big-1'], stealWindow: true, appSeed: 1 },
      collectionsDir,
      [],
    );
  });
  afterEach(() => sim.stop());

  it.each(Object.keys(CASES) as HostActionName[])('%s: the server does what the table says', async (name) => {
    const { reach, refusedInAGame } = CASES[name];
    await reach(sim);
    await sim.send('/host/game/pause');
    const paused = await sim.game();
    const send = requestOf(name, paused);

    const duringPause = await send(sim);

    if (HOST_ACTIONS[name].canRunInPause) {
      expect(duringPause).toBe('accepted');

      return;
    }

    expect(duringPause).toBe(refusedInAGame ?? 'paused');
    unchanged(paused, await sim.game());

    await sim.send('/host/game/resume');
    expect(await send(sim)).toBe(refusedInAGame ?? 'accepted');
  });
});

describe('Omit song and Repeat turn until the last Card', () => {
  const setups = (['omitSong', 'repeatTurn'] as const).flatMap((name) =>
    SMALL_COLLECTIONS.map((collection) => ({ name, collection })),
  );

  it.each(setups)('$name with $collection: the server takes it as long as the view allows it', async (setup) => {
    const { name, collection } = setup;
    const sim = await startSim(
      { players: 2, phoneless: 0, target: 10, collections: [collection], stealWindow: false, appSeed: 1 },
      collectionsDir,
      [],
    );

    try {
      const answers: string[] = [];

      for (let step = 0; step < MAX_STEPS && !answers.includes('deck-empty'); step += 1) {
        const state = await sim.game();
        const answer = await requestOf(name, state)(sim);
        await sim.settle();

        expect(answer).toBe(tvView(state).canChangeSong ? 'accepted' : 'deck-empty');
        answers.push(answer);
      }

      expect(new Set(answers)).toEqual(new Set(['accepted', 'deck-empty']));
    } finally {
      await sim.stop();
    }
  });
});
