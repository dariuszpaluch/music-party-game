import type { PlayerView, PublicPlayer, RevealView, StealWindow, TableView } from '../../shared/game';
import type { SpendAction } from './SpendActions';

export type GameView = PlayerView & { table: TableView };

type Result = { reveal: RevealView; active: PublicPlayer };
type InSteal = { active: PublicPlayer; steal: StealWindow; activeConfirmedSelection: number };

/**
 * The phone screen and the data it shows. `say` and `type` are the Answer step (the host's answer mode). `good` /
 * `bad`: my result, `stealWon` / `stealLost`: my Steal, `reveal`: everyone else. `stealDone`: my Steal is over, also
 * when my Selection time ran out (`confirmedSelection` null). `ownsteal`: the Steal window of my Turn, with no Thief.
 */
export type GameScreen =
  | { kind: 'paused' | 'trade' | 'selection' | 'skip' | 'ask' }
  | { kind: 'wait' | 'passed'; active: PublicPlayer }
  | { kind: 'say' | 'type'; position: number }
  | ({ kind: 'good' | 'bad' | 'stealWon' | 'stealLost' | 'reveal' } & Result)
  | ({ kind: 'steal' | 'thiefSelection' } & InSteal)
  | { kind: 'stealDone'; active: PublicPlayer; confirmedSelection: number | null }
  | { kind: 'otherThief'; steal: StealWindow; thief: PublicPlayer | undefined }
  | { kind: 'ownsteal'; confirmedSelection: number };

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
      : { kind: 'ownsteal', confirmedSelection: turn.position ?? 0 };
  }

  if (turn.step !== 'placing') {
    return turn.reveal && { kind: turn.reveal.outcome === 'right' ? 'good' : 'bad', reveal: turn.reveal, active: me };
  }

  if (turn.ask === 'open') {
    return { kind: 'ask' };
  }

  if (turn.confirmedSelection !== null) {
    return { kind: view.answerMode === 'voice' ? 'say' : 'type', position: turn.confirmedSelection };
  }

  return { kind: asking === 'skip' && me.canSkipSong ? 'skip' : 'selection' };
};

const othersTurn = (view: GameView, active: PublicPlayer): GameScreen | null => {
  const { me, table } = view;
  const { steal, reveal } = table.turn;
  // The active player's Answer Position: always set while the Steal window is open.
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
    return { kind: 'thiefSelection', active, steal, activeConfirmedSelection };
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

  if (turn.playerId === me.id) {
    return myTurn(view, asking);
  }

  const active = players.find(({ id }) => id === turn.playerId);

  return active ? othersTurn(view, active) : null;
};
