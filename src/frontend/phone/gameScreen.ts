import type { ClockView, PlayerView, PublicPlayer, RevealView, StealWindow, TableView } from '../../shared/game';
import type { SpendAction } from './turn/SpendActions';

export type GameView = PlayerView & { table: TableView };

type Result = { reveal: RevealView; active: PublicPlayer };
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
  | { kind: 'selection' | 'ask'; clock: ClockView | null }
  | { kind: 'wait' | 'passed'; active: PublicPlayer }
  | { kind: 'say' | 'type'; position: number; cardKey: string; clock: ClockView | null }
  | ({ kind: 'good' | 'bad' | 'stealWon' | 'stealLost' | 'reveal' | 'verdict' } & Result)
  | ({ kind: 'steal' } & InSteal)
  | ({ kind: 'thiefSelection'; clock: ClockView | null } & InSteal)
  | { kind: 'stealDone'; active: PublicPlayer; confirmedSelection: number | null }
  | { kind: 'otherThief'; steal: StealWindow; thief: PublicPlayer | undefined }
  | { kind: 'ownSteal'; confirmedSelection: number };

export type GameScreenKind = GameScreen['kind'];

const resultKind = (reveal: RevealView, meId: string): Extract<GameScreenKind, 'stealWon' | 'stealLost' | 'reveal'> => {
  if (reveal.stolenBy === meId) {
    return 'stealWon';
  }

  return reveal.steals.some(({ playerId }) => playerId === meId) ? 'stealLost' : 'reveal';
};

const otherThief = (view: GameView, steal: StealWindow): GameScreen => ({
  kind: 'otherThief',
  steal,
  thief: view.players.find(({ id }) => id === steal.thief?.playerId),
});

const myTurn = (view: GameView, asking: SpendAction | null): GameScreen | null => {
  const { me, table } = view;
  const { turn } = table;

  if (turn.step === 'stealing') {
    return turn.steal?.thief
      ? otherThief(view, turn.steal)
      : { kind: 'ownSteal', confirmedSelection: turn.position ?? 0 };
  }

  if (turn.step !== 'placing') {
    return turn.reveal && { kind: turn.reveal.outcome === 'right' ? 'good' : 'bad', reveal: turn.reveal, active: me };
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

const othersTurn = (view: GameView, active: PublicPlayer): GameScreen | null => {
  const { me, table } = view;
  const { steal, reveal, clock } = table.turn;
  const activeConfirmedSelection = table.turn.position ?? 0;

  if (reveal) {
    return { kind: resultKind(reveal, me.id), reveal, active };
  }

  if (!steal) {
    return { kind: 'wait', active };
  }

  if (!steal.thief) {
    return steal.passed.includes(me.id)
      ? { kind: 'passed', active }
      : { kind: 'steal', active, steal, activeConfirmedSelection };
  }

  if (steal.thief.playerId !== me.id) {
    return otherThief(view, steal);
  }

  if (steal.thief.selecting) {
    return { kind: 'thiefSelection', active, steal, activeConfirmedSelection, clock };
  }

  const mine = steal.confirmedSelections.find(({ playerId }) => playerId === me.id);

  return { kind: 'stealDone', active, confirmedSelection: mine?.position ?? null };
};

/** Chooses the phone screen. `asking` is the Skip or Trade question that I opened. Null: the view has no active player or no reveal yet to show. */
export const gameScreen = (view: GameView, asking: SpendAction | null = null): GameScreen | null => {
  const { me, players, table } = view;
  const { turn } = table;

  if (table.paused) {
    return { kind: 'paused' };
  }

  if (asking === 'trade' && me.canTrade) {
    return { kind: 'trade' };
  }

  const active = turn.playerId === me.id ? me : players.find(({ id }) => id === turn.playerId);

  if (view.phoneHost && active && turn.reveal?.answer?.verdict === 'pending') {
    return { kind: 'verdict', reveal: turn.reveal, active };
  }

  if (turn.playerId === me.id) {
    return myTurn(view, asking);
  }

  return active ? othersTurn(view, active) : null;
};
