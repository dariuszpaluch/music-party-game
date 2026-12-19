import { SKIP_COST, TRADE_COST, type PlayerView, type RevealView, type TableView } from '../../shared/game';
import type { SpendAction } from './SpendActions';
import { watchStage } from './watchStage';

export type GameView = PlayerView & { table: TableView };

/** `say` and `type` are the Answer step (the host's answer mode). `good` / `bad`: my result, `swin` / `sbad`: my steal, `reveal`: everyone else. */
export type GameScreen =
  | 'paused'
  | 'wait'
  | 'exch'
  | 'selection'
  | 'skip'
  | 'ask'
  | 'say'
  | 'type'
  | 'good'
  | 'bad'
  | 'steal'
  | 'passed'
  | 'thiefSelection'
  | 'sdone'
  | 'osteal'
  | 'ownsteal'
  | 'swin'
  | 'sbad'
  | 'reveal';

export const canTrade = ({ me, table }: GameView): boolean =>
  !table.paused && table.turn.playerId !== me.id && table.turn.step !== 'stealing' && me.tokens >= TRADE_COST;

const resultScreen = (reveal: RevealView | null, meId: string): GameScreen => {
  if (reveal?.stolenBy === meId) {
    return 'swin';
  }

  return reveal?.steals.some(({ playerId }) => playerId === meId) ? 'sbad' : 'reveal';
};

export const gameScreen = (view: GameView, asking: SpendAction | null = null): GameScreen => {
  const { me, table } = view;
  const { turn } = table;

  if (table.paused) {
    return 'paused';
  }

  if (turn.playerId === me.id) {
    if (turn.step === 'stealing') {
      return turn.steal?.thief ? 'osteal' : 'ownsteal';
    }

    if (turn.step !== 'placing') {
      return turn.reveal?.outcome === 'right' ? 'good' : 'bad';
    }

    if (turn.ask === 'open') {
      return 'ask';
    }

    if (turn.confirmedSelection !== null) {
      return view.answerMode === 'voice' ? 'say' : 'type';
    }

    return asking === 'skip' && me.tokens >= SKIP_COST ? 'skip' : 'selection';
  }

  if (asking === 'trade' && canTrade(view)) {
    return 'exch';
  }

  switch (watchStage(turn, me.id)) {
    case 'selecting':
    case 'typing':
      return 'wait';
    case 'reveal':
      return resultScreen(turn.reveal, me.id);
    case 'stealopen':
      return turn.steal?.passed.includes(me.id) ? 'passed' : 'steal';
    case 'othersteals':
      return 'osteal';
    case 'isteal':
      return 'thiefSelection';
    case 'stealdone':
      return 'sdone';
  }
};
