// The turn rules: pure functions (state in, new state out). Music and timers live in `turnEffects.ts`.
import { deckIsEnough, MAX_TOKENS, START_TOKENS, STEAL_MS, type AnswerMode, type Verdict } from '../../shared/game';
import type { MusicProblem } from '../../shared/music';
import { shuffle } from '../decks/buildDeck';
import { checkAnswer, type Answer } from './answer';
import { endGame, leadersOf, targetReached } from './ending';
import { refuse } from './gameStore';
import type { Card, GameState, Player, Table, Turn } from './state';

/**
 * Whether a card of `year` fits into `gap` of a sorted timeline. A card with the same year fits just before or just
 * after that card. Ported from Needledrop (MIT): `slotFits` in public/game.js.
 * @param timeline - Cards sorted by year.
 * @param gap - 0 = before the first card, `timeline.length` = after the last.
 * @param year - Year of the new card.
 * @returns true when the gap is right.
 */
export const placementIsRight = (timeline: readonly { year: number }[], gap: number, year: number): boolean => {
  const before = timeline[gap - 1];
  const after = timeline[gap];
  return (!before || before.year <= year) && (!after || year <= after.year);
};

/**
 * Puts a card into a sorted timeline, after the cards of the same year (for cards placed without a gap, e.g. a trade). Ported from Needledrop (MIT):
 * `insertSorted` in public/game.js.
 * @param timeline - Cards sorted by year (not changed).
 * @param card - New card.
 * @returns the new timeline.
 */
export const insertSorted = <T extends { year: number }>(timeline: readonly T[], card: T): T[] => {
  const index = timeline.findIndex((other) => other.year > card.year);
  const at = index === -1 ? timeline.length : index;
  return [...timeline.slice(0, at), card, ...timeline.slice(at)];
};

type StartInput = {
  /** The shuffled deck of the picked editions. */
  cards: readonly Card[];
  /** The names of the picked editions, for the TV. */
  editions: Table['editions'];
  /** Random function for the turn order; tests inject one. */
  random: () => number;
};

/**
 * A fresh turn for a player.
 * @param playerId - Active player.
 * @param card - The song they guess.
 * @returns the turn, guessing.
 */
export const newTurn = (playerId: string, card: Card): Turn => ({
  playerId,
  card,
  step: 'guessing',
  gap: null,
  selected: null,
  outcome: null,
  cover: null,
  problem: null,
  durationMs: null,
  answer: null,
  steals: [],
  stealEndsAt: null,
  stealRemaining: null,
  stealMs: STEAL_MS,
  thief: null,
  passed: [],
  stolenBy: null,
  autoNextStopped: false,
  ask: null,
  clock: null,
});

/**
 * Starts the game: a random turn order, one face-up card per player (dealt in that order), and the first turn.
 * @param state - The lobby.
 * @param input - Deck, picked editions and the random function.
 * @returns the game in phase `playing`.
 */
export const start = (state: GameState, { cards, editions, random }: StartInput): GameState => {
  if (state.phase !== 'lobby') return refuse('already-started');
  if (!state.players.length) return refuse('no-players');
  // Each player needs a starting card, and the first turn one more
  if (!deckIsEnough(cards.length, state.players.length)) return refuse('deck-empty');
  const order = shuffle(
    state.players.map(({ id }) => id),
    random,
  );
  const startingCard = (playerId: string): Card => cards[order.indexOf(playerId)];
  const firstTurnCard = cards[order.length];
  return {
    ...state,
    phase: 'playing',
    undo: [],
    players: state.players.map((player) => ({ ...player, tokens: START_TOKENS, timeline: [startingCard(player.id)] })),
    table: {
      paused: false,
      pending: [],
      editions,
      deck: cards.slice(order.length + 1),
      discard: [],
      order,
      turnIndex: 0,
      round: 1,
      target: state.target,
      turn: newTurn(order[0], firstTurnCard),
      tieBreak: null,
      lastTrade: null,
    },
  };
};

/**
 * A copy of the timeline with the card at an index.
 * @param timeline - Cards (not changed).
 * @param index - Where the card goes.
 * @param card - New card.
 */
const insertAt = (timeline: readonly Card[], index: number, card: Card): Card[] => [
  ...timeline.slice(0, index),
  card,
  ...timeline.slice(index),
];

/**
 * The table of a running game.
 * @param state - Current game.
 * @returns the table.
 * @throws HttpError 400 `not-playing` in the lobby and after the end.
 */
export const tableOf = (state: GameState): Table =>
  state.phase === 'playing' && state.table ? state.table : refuse('not-playing');

/**
 * Changes the turn.
 * @param state - Game with a table.
 * @param change - New turn fields.
 * @returns the new state.
 */
export const withTurn = (state: GameState, change: Partial<Turn>): GameState => {
  const table = tableOf(state);
  return { ...state, table: { ...table, turn: { ...table.turn, ...change } } };
};

/**
 * Checks that the player may choose a gap now (while guessing: a gap already picked may be changed or locked in) and
 * that the gap is on their timeline.
 * @param state - Current game.
 * @param playerId - Who sends it.
 * @param gap - 0 = before the first card, timeline length = after the last.
 * @param nowMs - The time now (ms since 1970). With it, a choice after the deadline of the running clock (gap pick or title) is refused:
 * the timer fires a little after the deadline, and a late pick must not win. Without it (the host plays for the
 * player) there is no deadline check.
 * @throws HttpError 400 `paused`, `not-your-turn`, `time-over` or `bad-gap`.
 */
const checkGapChoice = (state: GameState, playerId: string, gap: number, nowMs?: number): void => {
  const { turn, paused } = tableOf(state);
  // The pause check of every phone action. The steal, skip and trade tickets add theirs here too, and the steal
  // countdown must stop while `paused` is set.
  if (paused) refuse('paused');
  if (turn.playerId !== playerId || turn.step !== 'guessing') refuse('not-your-turn');
  // A paused clock has `endsAt` null: it has no running deadline
  if (nowMs !== undefined && turn.clock?.endsAt != null && nowMs >= turn.clock.endsAt) refuse('time-over');
  const timeline = state.players.find(({ id }) => id === playerId)?.timeline ?? [];
  if (!Number.isInteger(gap) || gap < 0 || gap > timeline.length) refuse('bad-gap');
};

/**
 * The active player taps a gap in the gap pick: only a selection. It starts no step. The TV shows it as a preview, the
 * phone gets it back after a reload, and the gap-pick timeout takes it as confirmed (`clock.ts`).
 * @param state - Current game.
 * @param playerId - Who selects.
 * @param gap - The gap.
 * @param nowMs - The time now (ms since 1970), to refuse a selection after the deadline.
 * @returns the state with the selection.
 * @throws HttpError 400 `paused`, `not-your-turn`, `time-over` or `bad-gap`.
 */
export const selectGap = (state: GameState, playerId: string, gap: number, nowMs?: number): GameState => {
  checkGapChoice(state, playerId, gap, nowMs);
  return withTurn(state, { selected: gap });
};

/**
 * Records the confirmed gap of the active player. The first one starts the ask step for a phone ("Znasz tytuł i
 * wykonawcę?"), and the title step for a seat without a phone. Another gap later keeps the step and its clock.
 * @param state - Game while the active player guesses.
 * @param gap - The gap.
 * @returns the state with the gap.
 */
export const confirmGap = (state: GameState, gap: number): GameState => {
  const { turn } = tableOf(state);
  const phone = state.players.find(({ id }) => id === turn.playerId)?.phone ?? false;
  return withTurn(state, { gap, selected: gap, ...(turn.gap === null && phone ? { ask: 'open' as const } : {}) });
};

/**
 * The active player confirms a gap ("Zatwierdź miejsce"): the gap is recorded and the turn moves into the ask step
 * (a phone) or the title step (a seat without a phone); the TV shows the card there. Confirming another gap changes it
 * and keeps the clock.
 * @param state - Current game.
 * @param playerId - Who picks.
 * @param gap - The gap.
 * @param nowMs - The time now (ms since 1970), to refuse a pick after the deadline.
 * @returns the state with the picked gap.
 * @throws HttpError 400 `paused`, `not-your-turn`, `time-over` or `bad-gap`.
 */
export const pickGap = (state: GameState, playerId: string, gap: number, nowMs?: number): GameState => {
  checkGapChoice(state, playerId, gap, nowMs);
  return confirmGap(state, gap);
};

/** What a lock-in carries: the typed title and artist, or `mode: 'voice'` (the player said it out loud: no text). */
export type LockInAnswer = Answer & { mode?: AnswerMode };

/**
 * The active player locks in a gap of their timeline, in the title step or straight from the gap pick. Sent in the
 * open ask step, it counts as TAK with the answer.
 * @param state - Current game.
 * @param playerId - Who sends the lock-in.
 * @param gap - 0 = before the first card, timeline length = after the last.
 * @param typed - Title and artist the player typed (both may be empty), and how they answered (default: typed).
 * @param nowMs - The time now (ms since 1970), to refuse a lock-in after the deadline.
 * @returns the state with the gap and the answer set (verdict still open); the reveal follows.
 * @throws HttpError 400 `paused`, `not-your-turn`, `time-over` or `bad-gap`.
 */
export const lockIn = (
  state: GameState,
  playerId: string,
  gap: number,
  typed: LockInAnswer = { title: '', artist: '' },
  nowMs?: number,
): GameState => {
  checkGapChoice(state, playerId, gap, nowMs);
  const mode = typed.mode ?? 'type';
  // A spoken answer has no text; the host hears it
  const title = mode === 'voice' ? '' : typed.title.trim();
  const artist = mode === 'voice' ? '' : typed.artist.trim();
  const { ask } = tableOf(state).turn;
  return withTurn(state, {
    gap,
    ask: ask === 'open' ? 'yes' : ask,
    answer: { title, artist, mode, verdict: 'pending', tokenGranted: false },
  });
};

/**
 * A copy of a player with their tokens changed by `by`, kept between 0 and `MAX_TOKENS`.
 * @param player - The player.
 * @param by - +1 or -1.
 */
const addToken = (player: Player, by: 1 | -1): Player => ({
  ...player,
  tokens: Math.min(MAX_TOKENS, Math.max(0, player.tokens + by)),
});

/**
 * Sets the verdict of the answer and moves the active player's token to match. A token is given only below the cap.
 * @param state - Game with a revealed turn that has an answer.
 * @param verdict - `given` (+1 token) or `none`.
 * @returns the new state.
 */
const settleAnswer = (state: GameState, verdict: Exclude<Verdict, 'pending'>): GameState => {
  const { turn } = tableOf(state);
  const { answer } = turn;
  if (!answer) return refuse('no-answer');
  const active = state.players.find(({ id }) => id === turn.playerId);
  const tokenGranted = verdict === 'given' && (active?.tokens ?? MAX_TOKENS) < MAX_TOKENS;
  return withTurn(
    {
      ...state,
      players: state.players.map((player) =>
        player.id === turn.playerId && tokenGranted ? addToken(player, 1) : player,
      ),
    },
    { answer: { ...answer, verdict, tokenGranted } },
  );
};

/**
 * The host decides the open verdict of the answer ("+1 żeton" or "Nie"; after the reveal, on the current turn only).
 * Only an answer the app did not accept waits for it, and it is decided once; "Cofnij ruch" takes it back.
 * @param state - Current game.
 * @param accepted - true = +1 token (below the cap), false = no token.
 * @returns the state with the verdict and the token count to match.
 * @throws HttpError 400 `not-revealed`, `no-answer` (the turn has no answer) or `verdict-decided`.
 */
export const judgeAnswer = (state: GameState, accepted: boolean): GameState => {
  const { turn } = tableOf(state);
  if (turn.step !== 'revealed') return refuse('not-revealed');
  if (!turn.answer) return refuse('no-answer');
  if (turn.answer.verdict !== 'pending') return refuse('verdict-decided');
  return settleAnswer(state, accepted ? 'given' : 'none');
};

/**
 * Reveals the song after the lock-in or the steal window. A right gap puts the card on the active player's timeline.
 * A wrong one gives it to the first challenger (in the order of the picks) whose gap is right, or discards it.
 * @param state - Game with a locked gap.
 * @returns the state with the outcome.
 */
export const reveal = (state: GameState): GameState => {
  const table = tableOf(state);
  const { turn } = table;
  if ((turn.step !== 'guessing' && turn.step !== 'stealing') || turn.gap === null) return refuse('not-your-turn');
  const active = state.players.find(({ id }) => id === turn.playerId);
  const right = placementIsRight(active?.timeline ?? [], turn.gap, turn.card.year);
  const stealer = right
    ? undefined
    : turn.steals.find(
        (pick) =>
          state.players.some(({ id }) => id === pick.playerId) &&
          placementIsRight(active?.timeline ?? [], pick.gap, turn.card.year),
      );
  const placed: GameState = {
    ...state,
    players: state.players.map((player) => {
      // A right gap keeps the order, so the card goes exactly where the player put it (matters for same years)
      if (right && player.id === turn.playerId) {
        return {
          ...player,
          timeline: insertAt(player.timeline, turn.gap ?? 0, turn.card),
          stats: { ...player.stats, right: player.stats.right + 1 },
        };
      }
      if (player.id !== stealer?.playerId) return player;
      return {
        ...player,
        timeline: insertSorted(player.timeline, turn.card),
        stats: { ...player.stats, steals: player.stats.steals + 1 },
      };
    }),
    table: {
      ...table,
      discard: right || stealer ? table.discard : [...table.discard, turn.card],
      turn: {
        ...turn,
        step: 'revealed',
        outcome: right ? 'right' : 'wrong',
        stolenBy: stealer?.playerId ?? null,
        stealEndsAt: null,
        stealRemaining: null,
      },
    },
  };
  // A typed answer the app accepts gives the token at once, also when the gap is wrong. Every other answer (spoken,
  // empty, wrong, no time) waits for the host's verdict. The token does not depend on the gap.
  const answer = turn.answer;
  return answer?.mode === 'type' && checkAnswer(answer, turn.card).correct ? settleAnswer(placed, 'given') : placed;
};

/**
 * Takes the top card of the deck.
 * @param deck - Remaining cards.
 * @returns the card and the rest, or undefined when the deck is used up.
 */
export const drawCard = (deck: readonly Card[]): { card: Card; deck: Card[] } | undefined =>
  deck.length ? { card: deck[0], deck: deck.slice(1) } : undefined;

/**
 * The table with the turn pointer on `index` of the order. In a tie-break the pointer skips the players who are not
 * tied. Past the last turn of the round a new round starts and the late players join the end of the order.
 * @param table - Current table (not changed).
 * @param index - Wanted position; `order.length` or more means the round is over.
 * @returns the table with the new `turnIndex`, `order`, `pending` and `round` (the turn itself is not changed).
 */
export const moveTo = (table: Table, index: number): Table => {
  const plays = (id: string): boolean => !table.tieBreak?.length || table.tieBreak.includes(id);
  const found = table.order.findIndex((id, i) => i >= index && plays(id));
  if (found !== -1) return { ...table, turnIndex: found };
  const order = [...table.order, ...table.pending];
  return { ...table, order, pending: [], turnIndex: Math.max(0, order.findIndex(plays)), round: table.round + 1 };
};

/**
 * The table for the turn at `index`, or undefined when the game ends there. At the end of a round the game ends when
 * someone has reached the target and one player leads alone. Leaders with the same cards and tokens play a tie-break
 * round (only them), again and again until one leads. A round that does not end the game is a normal round.
 * @param state - Game with the players' scores (the table of the argument may be newer than `state.table`).
 * @param table - The table to move.
 * @param index - Wanted position in the order.
 * @returns the moved table.
 */
export const nextTable = (state: GameState, table: Table, index: number): Table | undefined => {
  const moved = moveTo(table, index);
  if (moved.round === table.round) return moved;
  if (!table.tieBreak && !targetReached(state)) return moved;
  const leaders = leadersOf(state.players);
  return leaders.length < 2 ? undefined : moveTo({ ...table, tieBreak: leaders }, table.order.length);
};

/**
 * Who shares 1st place when the deck runs out before the turn at `index`: the tied leaders when the tie-break round
 * is not finished, nobody otherwise (the scores decide).
 * @param table - The table.
 * @param index - Wanted position in the order.
 * @returns the ids, or undefined.
 */
export const tieShare = (table: Table, index: number): string[] | undefined =>
  table.tieBreak && moveTo(table, index).round === table.round ? table.tieBreak : undefined;

/**
 * "Next" on the host screen: the next player in the order gets a new card. After the last player a new round starts,
 * unless someone has reached the target: then the game ends, so everyone has had the same number of turns. Leaders who
 * are equal play a tie-break (see `nextTable`). An empty deck ends the game at once.
 * @param state - Game after the reveal.
 * @returns the state with the new turn, or the ended game.
 */
export const next = (state: GameState): GameState => {
  const table = tableOf(state);
  if (table.paused) return refuse('paused');
  if (table.turn.step !== 'revealed') return refuse('not-revealed');
  const drawn = drawCard(table.deck);
  const moved = drawn && nextTable(state, table, table.turnIndex + 1);
  if (!drawn) return endGame(state, tieShare(table, table.turnIndex + 1));
  if (!moved) return endGame(state);
  const playerId = moved.order[moved.turnIndex] ?? refuse('no-players');
  return { ...state, table: { ...moved, deck: drawn.deck, turn: newTurn(playerId, drawn.card) } };
};

/**
 * Whether the turn still guesses this track. Music answers arrive later than the state can change (a "Next" click
 * in between), so every music result names its track.
 * @param state - Current game.
 * @param trackId - Track the music call was about.
 * @param step - The step the turn must be in.
 */
const isCurrent = (state: GameState, trackId: string, step: Turn['step']): boolean =>
  state.table?.turn.card.trackId === trackId && state.table.turn.step === step;

/**
 * Spotify cannot play the track: the card goes to the discard pile and the same player gets the next card, free.
 * With no card left the card stays and the host sees the problem.
 * @param state - Current game.
 * @param trackId - The track that failed.
 * @returns the new state (the same object when the turn moved on).
 */
export const skipUnavailable = (state: GameState, trackId: string): GameState => {
  if (!isCurrent(state, trackId, 'guessing')) return state;
  const table = tableOf(state);
  const drawn = drawCard(table.deck);
  if (!drawn) return withTurn(state, { problem: 'track-unavailable' });
  return {
    ...state,
    table: {
      ...table,
      deck: drawn.deck,
      discard: [...table.discard, table.turn.card],
      turn: newTurn(table.turn.playerId, drawn.card),
    },
  };
};

/**
 * Records why the song of the turn does not play, or clears it (null).
 * @param state - Current game.
 * @param trackId - The track the music call was about.
 * @param problem - The problem, or null.
 * @returns the new state (the same object when the turn moved on).
 */
export const setProblem = (state: GameState, trackId: string, problem: MusicProblem | null): GameState =>
  state.table?.turn.card.trackId === trackId ? withTurn(state, { problem }) : state;

/**
 * Records the song length the speaker reported when the song started.
 * @param state - Current game.
 * @param trackId - The track that started.
 * @param durationMs - Length in ms, or null when unknown.
 * @returns the new state (the same object when the turn moved on).
 */
export const setDuration = (state: GameState, trackId: string, durationMs: number | null): GameState =>
  state.table?.turn.card.trackId === trackId ? withTurn(state, { durationMs }) : state;

/**
 * Adds the cover of the revealed song.
 * @param state - Current game.
 * @param trackId - The track of the cover.
 * @param cover - Image URL.
 * @returns the new state (the same object before the reveal or when the turn moved on).
 */
export const setCover = (state: GameState, trackId: string, cover: string): GameState =>
  isCurrent(state, trackId, 'revealed') ? withTurn(state, { cover }) : state;
