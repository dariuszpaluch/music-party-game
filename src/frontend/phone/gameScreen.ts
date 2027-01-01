import type {
  AnsweredRevealView,
  ClockView,
  PlacingClock,
  PlayingPlayerView,
  PublicPlayer,
  RevealView,
  StealingClock,
  StealWindow,
} from '../../shared/game';
import type { SpendAction } from './turn/SpendActions';

type Result = { reveal: RevealView; active: PublicPlayer };
type Thief = NonNullable<StealWindow['thief']>;
export type ClaimedSteal = StealWindow & { thief: Thief };
/** A Verdict that waits for me, the Phone host. `active`: the player who gave the Answer. */
export type OpenVerdict = { reveal: AnsweredRevealView; active: PublicPlayer };
type InSteal = { active: PublicPlayer; steal: StealWindow; activeConfirmedSelection: number };

/**
 * The phone screen and the data it shows. `say` and `type` are the Answer step (the host's answer mode). `good` /
 * `bad`: my result, `stealWon` / `stealLost`: my Steal, `reveal`: everyone else. `stealDone`: my Steal is over, also
 * when my Selection time ran out (`confirmedSelection` null). `ownSteal`: the Steal window of my Turn, with no Thief.
 * `cardKey`: the key of the typed Answer (`TurnView.cardKey`). `verdict`: I am the Phone host and the Verdict is open,
 * in any Turn, also mine.
 */
export type GameScreen =
  | { kind: 'paused' | 'trade' | 'skip' }
  | { kind: 'selection' | 'ask'; clock: ClockView<PlacingClock> | null }
  | { kind: 'wait' | 'passed'; active: PublicPlayer }
  | { kind: 'say' | 'type'; position: number; cardKey: string; clock: ClockView<PlacingClock> | null }
  | ({ kind: 'good' | 'bad' | 'stealWon' | 'stealLost' | 'reveal' } & Result)
  | ({ kind: 'verdict' } & OpenVerdict)
  | ({ kind: 'steal' } & InSteal)
  | ({ kind: 'thiefSelection'; clock: ClockView<StealingClock> | null } & InSteal)
  | { kind: 'stealDone'; active: PublicPlayer; confirmedSelection: number | null }
  | { kind: 'otherThief'; steal: ClaimedSteal; thief: PublicPlayer | undefined }
  | { kind: 'ownSteal'; confirmedSelection: number };

export type GameScreenKind = GameScreen['kind'];

const resultKind = (reveal: RevealView, meId: string): Extract<GameScreenKind, 'stealWon' | 'stealLost' | 'reveal'> => {
  if (reveal.stolenBy === meId) {
    return 'stealWon';
  }

  return reveal.steals.some(({ playerId }) => playerId === meId) ? 'stealLost' : 'reveal';
};

const otherThief = (view: PlayingPlayerView, steal: StealWindow, thief: Thief): GameScreen => ({
  kind: 'otherThief',
  steal: { ...steal, thief },
  thief: view.players.find(({ id }) => id === thief.playerId),
});

const myTurn = (view: PlayingPlayerView, asking: SpendAction | null): GameScreen => {
  const { me, table } = view;
  const { turn } = table;

  if (turn.step === 'stealing') {
    const { steal } = turn;

    return steal.thief ? otherThief(view, steal, steal.thief) : { kind: 'ownSteal', confirmedSelection: turn.position };
  }

  if (turn.step === 'revealed') {
    return { kind: turn.reveal.outcome === 'right' ? 'good' : 'bad', reveal: turn.reveal, active: me };
  }

  const { clock } = turn;

  if (turn.ask === 'open') {
    return { kind: 'ask', clock };
  }

  if (turn.confirmedSelection !== null) {
    const kind = view.answerMode === 'voice' ? 'say' : 'type';

    return { kind, position: turn.confirmedSelection, cardKey: turn.cardKey, clock };
  }

  return asking === 'skip' && me.canSkipSong ? { kind: 'skip' } : { kind: 'selection', clock };
};

const othersTurn = (view: PlayingPlayerView, active: PublicPlayer): GameScreen => {
  const { me, table } = view;
  const { turn } = table;

  if (turn.step === 'placing') {
    return { kind: 'wait', active };
  }

  if (turn.step === 'revealed') {
    return { kind: resultKind(turn.reveal, me.id), reveal: turn.reveal, active };
  }

  const { steal, clock, position: activeConfirmedSelection } = turn;

  if (!steal.thief) {
    return steal.passed.includes(me.id)
      ? { kind: 'passed', active }
      : { kind: 'steal', active, steal, activeConfirmedSelection };
  }

  if (steal.thief.playerId !== me.id) {
    return otherThief(view, steal, steal.thief);
  }

  if (steal.thief.selecting) {
    return { kind: 'thiefSelection', active, steal, activeConfirmedSelection, clock };
  }

  const mine = steal.confirmedSelections.find(({ playerId }) => playerId === me.id);

  return { kind: 'stealDone', active, confirmedSelection: mine?.position ?? null };
};

const activePlayerOf = ({ me, players, table: { turn } }: PlayingPlayerView): PublicPlayer | undefined =>
  turn.playerId === me.id ? me : players.find(({ id }) => id === turn.playerId);

/** Null: I am not the Phone host, no Verdict is open, or a Pause holds it back. */
export const openVerdictOf = (view: PlayingPlayerView): OpenVerdict | null => {
  const { turn, paused } = view.table;

  if (!view.phoneHost || paused || turn.step !== 'revealed' || turn.position === null) {
    return null;
  }

  const active = activePlayerOf(view);

  return active && turn.reveal.answer.verdict === 'pending' ? { reveal: turn.reveal, active } : null;
};

/** Chooses the phone screen. `asking` is the Skip or Trade question that I opened. Null: the view has no active player. */
export const gameScreen = (view: PlayingPlayerView, asking: SpendAction | null = null): GameScreen | null => {
  const { me, table } = view;
  const { turn } = table;

  if (table.paused) {
    return { kind: 'paused' };
  }

  if (asking === 'trade' && me.canTrade) {
    return { kind: 'trade' };
  }

  const verdict = openVerdictOf(view);

  if (verdict) {
    return { kind: 'verdict', ...verdict };
  }

  if (turn.playerId === me.id) {
    return myTurn(view, asking);
  }

  const active = activePlayerOf(view);

  return active ? othersTurn(view, active) : null;
};
