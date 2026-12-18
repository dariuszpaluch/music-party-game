// Searches the views as text for a song before its reveal, as the party e2e tests do (`e2e/partyTable.ts`).
import type { Card, GameState } from '../server/game/state';
import { hostView } from '../server/game/views';
import { UNDO_LIMIT } from '../shared/game';
import { seatsInGame, type Invariant, type Sim } from './harness';
import { recordedStep } from './undoRules';

type Hidden = { card: Card; cover: string | null };

type Snapshot = { current: Hidden | null; revealed: Set<string>; gone: Hidden[] };

type Memory = Snapshot & { history: Snapshot[] };

const snapshotOf = ({ current, revealed, gone }: Memory): Snapshot => ({
  current,
  revealed: new Set(revealed),
  gone: [...gone],
});

const memories = new WeakMap<Sim, Memory>();

const lastRead = new WeakMap<Sim, string>();

/** The artist and the year count only when no card that a screen may show has the same one. */
export const secretsOf = ({ card, cover }: Hidden, shown: readonly Card[]): string[] => {
  const inJson = (text: string): string => JSON.stringify(text).slice(1, -1);
  const secrets = [inJson(card.title), card.trackId];

  if (cover) {
    secrets.push(inJson(cover));
  }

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

  const { card, step, cover } = table.turn;
  const { current } = memory;
  const lost = current && current.card.trackId !== card.trackId && !memory.revealed.has(current.card.trackId);

  return {
    ...memory,
    current: step === 'revealed' ? null : { card, cover },
    gone: lost ? [...memory.gone, current] : memory.gone,
    revealed: step === 'revealed' ? new Set(memory.revealed).add(card.trackId) : memory.revealed,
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
  const known = memories.get(sim) ?? { current: null, revealed: new Set<string>(), gone: [], history: [] };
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
    table?.turn.card.trackId,
    table?.turn.thief,
    table?.paused,
    hidden.map(({ card }) => card.trackId),
    state.players.length,
    state.removed.length,
  ]);

  if (sim.lastMove !== 'undo' && lastRead.get(sim) === fingerprint) {
    return;
  }

  lastRead.set(sim, fingerprint);
  const views: Record<string, string> = { host: JSON.stringify(hostView(state, sim.now())) };
  await Promise.all(
    seatsInGame(sim, state).map(async ({ playerId, token }) => {
      views[`phone ${playerId}`] = await sim.read('/player/view', token);
    }),
  );
  const shown = shownCards(state);
  const leaks = hidden.flatMap((song) =>
    leaksIn(secretsOf(song, shown), views).map((leak) => `${leak} (song ${song.card.trackId})`),
  );

  if (leaks.length) {
    throw new Error(`a screen got a song before its reveal: ${leaks.join(' | ')}`);
  }
};
