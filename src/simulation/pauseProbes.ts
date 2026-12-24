import type { GameState } from '../server/game/state';
import { SKIP_COST, STEAL_COST, TRADE_COST } from '../shared/game';
import type { Sim } from './harness';
import { playingTable, unchanged } from './pauseRules';
import { thiefOf } from './stealRules';
import { tokensOf } from './tokenRules';
import { activeId, actorsOf, canSendAs, positionOf, sendAs, type PlayerRoute } from './turnMoves';
import { stackOf, undoCounts } from './undoRules';

const PHONE_KINDS = [
  'select',
  'confirm',
  'ask',
  'answer',
  'claim',
  'pass',
  'selectSteal',
  'steal',
  'skip',
  'trade',
] as const satisfies PlayerRoute[];
type PhoneKind = (typeof PHONE_KINDS)[number];

const refusalCounts = (): Record<PhoneKind, number> =>
  Object.fromEntries(PHONE_KINDS.map((kind) => [kind, 0])) as Record<PhoneKind, number>;
export const pausedRefusals = refusalCounts();

export const resetRefusalCounts = (): void => {
  Object.assign(pausedRefusals, refusalCounts());
};

const phoneRequest = (sim: Sim, state: GameState, kind: PhoneKind): (() => Promise<Response>) | null => {
  const table = playingTable(state);

  if (!table) {
    return null;
  }

  const { turn } = table;
  const active = activeId(state);
  const others = actorsOf(sim, state).filter(({ playerId }) => playerId !== active);
  const placing = turn.step === 'placing';
  const position = positionOf(state, 'right');
  const answer = { title: turn.card.title, artist: turn.card.artist };
  const playerWhoCanSteal = others.find(({ playerId }) => tokensOf(state, playerId) >= STEAL_COST);
  const windowThief = thiefOf(state);
  const thief = state.players.find(({ id }) => id === windowThief?.playerId);
  const trader = actorsOf(sim, state).find(
    ({ playerId }) => tokensOf(state, playerId) >= TRADE_COST && (playerId !== active || turn.step === 'revealed'),
  );
  const via = (playerId: string, route: PhoneKind, body: object = {}) =>
    canSendAs(sim, playerId, route) ? () => sendAs(sim, state, playerId, route, body) : false;
  const positionNextToConfirmed = turn.position === 0 ? 1 : 0;
  const thiefAsks = (route: 'selectSteal' | 'steal') =>
    !!windowThief?.selecting && !!thief && via(thief.id, route, { position: positionNextToConfirmed });
  const requests: Record<PhoneKind, (() => Promise<Response>) | false | undefined> = {
    select: placing && via(active, 'select', { position }),
    confirm: placing && via(active, 'confirm', { position }),
    ask: placing && turn.ask === 'open' && via(active, 'ask', { knows: true }),
    answer: placing && via(active, 'answer', { position, ...answer }),
    claim: turn.step === 'stealing' && !windowThief && !!playerWhoCanSteal && via(playerWhoCanSteal.playerId, 'claim'),
    pass: turn.step === 'stealing' && !!playerWhoCanSteal && via(playerWhoCanSteal.playerId, 'pass'),
    selectSteal: thiefAsks('selectSteal'),
    steal: thiefAsks('steal'),
    skip: placing && tokensOf(state, active) >= SKIP_COST && table.deck.length > 0 && via(active, 'skip'),
    trade: table.deck.length > 0 && !!trader && via(trader.playerId, 'trade'),
  };

  return requests[kind] || null;
};

const probePausedUndo = async (sim: Sim): Promise<void> => {
  const top = stackOf(sim).at(-1);

  if (!top) {
    return;
  }

  const res = await sim.send('/host/game/undo', { move: top.move, depth: stackOf(sim).length });
  const body = await res.text();

  if (res.ok || !body.includes('paused')) {
    throw new Error(`an undo of a paused game answered ${res.status} ${body}`);
  }

  undoCounts.refused.paused += 1;
};

/** Counts the refusals per kind. A kind that a running game would refuse too is not sent: it would prove nothing. */
export const probePaused = async (sim: Sim, state: GameState): Promise<void> => {
  for (const kind of PHONE_KINDS) {
    const request = phoneRequest(sim, state, kind);

    if (!request) {
      continue;
    }

    const res = await request();
    const body = await res.text();

    if (res.ok) {
      throw new Error(`${kind} of a phone was accepted in a paused game`);
    }

    if (!body.includes('paused')) {
      throw new Error(`${kind} of a phone was refused in a paused game, but not for the pause: ${body}`);
    }

    pausedRefusals[kind] += 1;
  }

  await probePausedUndo(sim);
  unchanged(state, await sim.game());
};
