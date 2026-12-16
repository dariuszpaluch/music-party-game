import { refuse } from "./gameStore";
import type { GameState } from "./state";
import { startSteal } from "./steal";
import { lockIn, tableOf, withTurn } from "./turn";

/** NIE, or the ask clock ran out: no answer, no token (no verdict waits for the host), and the steal window opens. */
export const giveUp = (
  state: GameState,
  nowMs: number,
  stealMs?: number,
): GameState => {
  const { turn } = tableOf(state);
  const locked = lockIn(state, turn.playerId, turn.selected ?? turn.gap ?? 0);
  const answer = {
    title: "",
    artist: "",
    mode: "type" as const,
    verdict: "none" as const,
    tokenGranted: false,
  };
  return startSteal(withTurn(locked, { ask: "no", answer }), nowMs, stealMs);
};

export const answerAsk = (
  state: GameState,
  playerId: string,
  knows: boolean,
  nowMs: number,
  stealMs?: number,
): GameState => {
  const { turn, paused } = tableOf(state);
  if (paused) return refuse("paused");
  if (
    turn.playerId !== playerId ||
    turn.step !== "guessing" ||
    turn.ask !== "open"
  )
    return refuse("not-your-turn");
  if (turn.clock?.endsAt != null && nowMs >= turn.clock.endsAt)
    return refuse("time-over");
  return knows
    ? withTurn(state, { ask: "yes" })
    : giveUp(state, nowMs, stealMs);
};
