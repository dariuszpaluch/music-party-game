// A paused game gets every phone move that the game would accept if it ran, and the host's undo: all must be refused
// for the pause. The moves that call it are in `hostMoves.ts`.
import type { GameState } from '../server/game/state';
import { SKIP_COST, STEAL_COST, TRADE_COST } from '../shared/game';
import type { Sim } from './harness';
import { playingTable, unchanged } from './pauseRules';
import { tokensOf } from './tokenRules';
import { activeId, actorsOf, canSendAs, gapOf, sendAs, type PlayerRoute } from './turnMoves';
import { stackOf, undoCounts } from './undoRules';

const PHONE_KINDS = [
  'select',
  'pick',
  'ask',
  'lock-in',
  'claim',
  'pass',
  'steal',
  'skip',
  'trade',
] as const satisfies PlayerRoute[];
type PhoneKind = (typeof PHONE_KINDS)[number];

/** A zero count for each kind of phone move. */
const refusalCounts = (): Record<PhoneKind, number> =>
  Object.fromEntries(PHONE_KINDS.map((kind) => [kind, 0])) as Record<PhoneKind, number>;
/** How often a phone move that the game would accept if it ran was refused in a paused game, per kind of move. The test reads it. */
export const pausedRefusals = refusalCounts();

/** Sets the counts of the refusals back to zero. */
export const resetRefusalCounts = (): void => {
  Object.assign(pausedRefusals, refusalCounts());
};

/**
 * The request of a phone move that is right in every way but the pause: the right gap and answer, a challenger with
 * tokens, a thief who picks a free gap, a player with the tokens to spend. The rules are read from the stored game
 * (as the expected answers of the moves do) and written again here.
 * @param sim - The game.
 * @param state - The stored game (paused, with a table).
 * @param kind - Which move.
 * @returns the request, or null when a running game would refuse this move too (the pause would prove nothing).
 */
const phoneRequest = (sim: Sim, state: GameState, kind: PhoneKind): (() => Promise<Response>) | null => {
  const table = playingTable(state);
  if (!table) return null;
  const { turn } = table;
  const active = activeId(state);
  const others = actorsOf(sim, state).filter(({ playerId }) => playerId !== active);
  const guessing = turn.step === 'guessing';
  const gap = gapOf(state, 'right');
  const answer = { title: turn.card.title, artist: turn.card.artist };
  const challenger = others.find(({ playerId }) => tokensOf(state, playerId) >= STEAL_COST);
  // A thief the host removed has no tokens and no player: its pick would not be refused for the pause
  const thief = state.players.find(({ id }) => id === turn.thief?.playerId);
  const trader = actorsOf(sim, state).find(
    ({ playerId }) => tokensOf(state, playerId) >= TRADE_COST && !(turn.step === 'stealing' && playerId === active),
  );
  // The host plays for a player without a phone the same way, so a pause must refuse those moves too
  const via = (playerId: string, route: PhoneKind, body: object = {}) =>
    canSendAs(sim, playerId, route) ? () => sendAs(sim, state, playerId, route, body) : false;
  const requests: Record<PhoneKind, (() => Promise<Response>) | false | undefined> = {
    select: guessing && via(active, 'select', { gap }),
    pick: guessing && via(active, 'pick', { gap }),
    ask: guessing && turn.ask === 'open' && via(active, 'ask', { knows: true }),
    'lock-in': guessing && via(active, 'lock-in', { gap, ...answer }),
    claim: turn.step === 'stealing' && !turn.thief && !!challenger && via(challenger.playerId, 'claim'),
    pass: turn.step === 'stealing' && !!challenger && via(challenger.playerId, 'pass'),
    // The gap next to the locked one: a thief may pick it
    steal: !!turn.thief?.picking && !!thief && via(thief.id, 'steal', { gap: turn.gap === 0 ? 1 : 0 }),
    skip: guessing && tokensOf(state, active) >= SKIP_COST && table.deck.length > 0 && via(active, 'skip'),
    trade: table.deck.length > 0 && !!trader && via(trader.playerId, 'trade'),
  };
  return requests[kind] || null;
};

/**
 * Sends the host's undo to a paused game (with the step that is on top): refused, because the old song would resume
 * instead of the new one starting. A game with nothing to undo has nothing to probe.
 * @param sim - The game.
 */
const probePausedUndo = async (sim: Sim): Promise<void> => {
  const top = stackOf(sim).at(-1);
  if (!top) return;
  const res = await sim.send('/host/game/undo', { move: top.move, depth: stackOf(sim).length });
  const body = await res.text();
  if (res.ok || !body.includes('paused')) throw new Error(`an undo of a paused game answered ${res.status} ${body}`);
  undoCounts.refused.paused += 1;
};

/**
 * Sends a paused game every phone move that it would accept if it ran, and counts the refusals per kind. A kind that
 * a running game would refuse too is not sent: a refusal for another reason would not show that the pause refuses.
 * @param sim - The game.
 * @param state - The stored game (paused, with a table).
 */
export const probePaused = async (sim: Sim, state: GameState): Promise<void> => {
  for (const kind of PHONE_KINDS) {
    const request = phoneRequest(sim, state, kind);
    if (!request) continue;
    const res = await request();
    const body = await res.text();
    if (res.ok) throw new Error(`${kind} of a phone was accepted in a paused game`);
    if (!body.includes('paused'))
      throw new Error(`${kind} of a phone was refused in a paused game, but not for the pause: ${body}`);
    pausedRefusals[kind] += 1;
  }
  await probePausedUndo(sim);
  unchanged(state, await sim.game());
};
