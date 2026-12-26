import type { Card, GameState } from '../server/game/state';
import { tvView } from '../server/game/views';
import { FILE_COVER_PATH } from '../shared/covers';
import { UNDO_LIMIT } from '../shared/game';
import { joinedPlayersInGame, type Invariant, type Sim } from './harness';
import { thiefOf } from './stealRules';
import { recordedStep } from './undoRules';

type Snapshot = { current: Card | null; revealed: Set<string>; gone: Card[] };

type Memory = Snapshot & { history: Snapshot[] };

const snapshotOf = ({ current, revealed, gone }: Memory): Snapshot => ({
  current,
  revealed: new Set(revealed),
  gone: [...gone],
});

const memories = new WeakMap<Sim, Memory>();

const lastRead = new WeakMap<Sim, string>();

/** The artist and the year count only when no card that a screen may show has the same one. */
export const secretsOf = (card: Card, shown: readonly Card[]): string[] => {
  const inJson = (text: string): string => JSON.stringify(text).slice(1, -1);
  const secrets = [
    inJson(card.title),
    card.songId,
    ...(card.sources.file === undefined ? [] : [inJson(card.sources.file)]),
  ];

  if (!shown.some(({ artist }) => artist === card.artist)) {
    secrets.push(inJson(card.artist));
  }

  if (!shown.some(({ year }) => year === card.year)) {
    secrets.push(`"year":${card.year}`);
  }

  return secrets;
};

export const leaksIn = (secrets: readonly string[], views: Record<string, string>): string[] =>
  Object.entries(views).flatMap(([who, text]) =>
    secrets.filter((secret) => text.includes(secret)).map((s) => `${who}: ${s}`),
  );

const follow = (memory: Memory, { table }: GameState): Memory => {
  if (!table) {
    return { ...memory, current: null, gone: [], revealed: new Set() };
  }

  const { turn } = table;
  const { card } = turn;
  const { current } = memory;

  const lost = current && current.songId !== card.songId && !memory.revealed.has(current.songId);

  return {
    ...memory,
    current: turn.step === 'revealed' ? null : card,
    gone: lost ? [...memory.gone, current] : memory.gone,
    revealed: turn.step === 'revealed' ? new Set(memory.revealed).add(card.songId) : memory.revealed,
  };
};

const shownCards = ({ players, table }: GameState): Card[] => [
  ...players.flatMap(({ timeline }) => timeline),
  ...(table?.turn.step === 'revealed' ? [table.turn.card] : []),
  ...(table?.lastTrade ? [table.lastTrade.card] : []),
];

const withHistory = (known: Memory, { lastMove }: Sim, state: GameState, before: GameState | undefined): Memory => {
  if (lastMove === 'undo') {
    const back = known.history.at(-1);

    if (!back) {
      throw new Error('simulator: an undo came with no memory of a game to go back to');
    }

    return { ...back, history: known.history.slice(0, -1) };
  }

  if (!state.undo.length) {
    return { ...known, history: [] };
  }

  if (before && recordedStep(before, state)) {
    return { ...known, history: [...known.history, snapshotOf(known)].slice(-UNDO_LIMIT) };
  }

  return known;
};

export const noSongBeforeReveal: Invariant = async (state, sim, before, quick) => {
  const known = memories.get(sim) ?? {
    current: null,
    revealed: new Set<string>(),
    gone: [],
    history: [],
  };
  const memory = follow(withHistory(known, sim, state, before), state);
  memories.set(sim, memory);
  const hidden = [...(memory.current ? [memory.current] : []), ...memory.gone];

  if (quick) {
    return;
  }

  if (!hidden.length) {
    lastRead.delete(sim);

    return;
  }

  const { table } = state;
  const fingerprint = JSON.stringify([
    table?.turn.step,
    table?.turn.card.songId,
    thiefOf(state),
    table?.paused,
    hidden.map(({ songId }) => songId),
    state.players.length,
    state.removed.length,
  ]);

  if (sim.lastMove !== 'undo' && lastRead.get(sim) === fingerprint) {
    return;
  }

  lastRead.set(sim, fingerprint);
  const views: Record<string, string> = {
    tv: JSON.stringify(tvView(state, sim.now())),
    'tv song file': sim.songFileEvents(),
  };
  await Promise.all(
    joinedPlayersInGame(sim, state).map(async ({ playerId, playerKey }) => {
      views[`phone ${playerId}`] = await sim.read('/player/view', playerKey);
    }),
  );
  const shown = shownCards(state);
  const leaks = [
    ...hidden.flatMap((song) => leaksIn(secretsOf(song, shown), views).map((leak) => `${leak} (song ${song.songId})`)),
    ...(memory.current ? leaksIn([FILE_COVER_PATH], views) : []),
  ];

  if (leaks.length) {
    throw new Error(`a screen got a song before its reveal: ${leaks.join(' | ')}`);
  }
};
