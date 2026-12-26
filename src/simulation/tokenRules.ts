import type { GameState } from '../server/game/state';
import { MAX_TOKENS, TRADE_COST } from '../shared/game';
import type { Invariant, Sent } from './harness';

export const capCounts = { given: 0 };

/**
 * Watches both ways a verdict is set (a typed answer at the reveal, the host's "+1 żeton") by comparing the game after
 * each move with the game after the move before. An undo is skipped: it takes the game back. A Trade or a removal can
 * reveal too: the trader paid, and the removed player is gone.
 */
export const verdictRespectsCap: Invariant = (state, sim, before) => {
  const [was, now] = [before?.table?.turn, state.table?.turn];

  if (sim.lastMove === 'undo' || !before || !was || !now?.answer || was.card.spotifyId !== now.card.spotifyId) {
    return;
  }

  if (now.answer.verdict === 'pending' || (was.answer && was.answer.verdict === now.answer.verdict)) {
    return;
  }

  const given = now.answer.verdict === 'given';
  const granted = given && tokensOf(before, now.playerId) < MAX_TOKENS;

  if (given && !granted) {
    capCounts.given += 1;
  }

  if (now.answer.tokenGranted !== granted) {
    throw new Error(`tokenGranted is ${now.answer.tokenGranted}, not ${granted}`);
  }

  const trade = state.table?.lastTrade;
  const traderId = trade?.id === before.table?.lastTrade?.id ? undefined : trade?.playerId;

  for (const { id } of before.players.filter((player) => state.players.some((other) => other.id === player.id))) {
    const paid = id === traderId ? TRADE_COST : 0;
    const want = tokensOf(before, id) - paid + (granted && id === now.playerId ? 1 : 0);

    if (tokensOf(state, id) !== want) {
      throw new Error(`${id} has ${tokensOf(state, id)} tokens after the verdict, not ${want}`);
    }
  }
};

export const tokensOf = (state: GameState, playerId: string): number =>
  state.players.find(({ id }) => id === playerId)?.tokens ?? NaN;

export const tokensChangedOnly = (before: GameState, after: GameState, who: string, expected: number): void => {
  for (const { id } of before.players) {
    const want = id === who ? expected : tokensOf(before, id);

    if (tokensOf(after, id) !== want) {
      throw new Error(`${id} has ${tokensOf(after, id)} tokens, not ${want}`);
    }
  }
};

/** The active player gets a token exactly when the host accepted and they had less than `MAX_TOKENS`. */
export const verdictChange =
  (accepted: boolean): NonNullable<Sent['changes']> =>
  (before, after) => {
    const turn = after.table?.turn;
    const active = before.table?.turn.playerId ?? '';
    const granted = accepted && tokensOf(before, active) < MAX_TOKENS;

    if (turn?.answer?.verdict !== (accepted ? 'given' : 'none') || turn.answer.tokenGranted !== granted) {
      throw new Error(`the answer is ${JSON.stringify(turn?.answer)}, expected a token: ${granted}`);
    }

    tokensChangedOnly(before, after, active, tokensOf(before, active) + (granted ? 1 : 0));
  };
