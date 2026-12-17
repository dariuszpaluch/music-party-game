import { SKIP_COST, TRADE_COST, type PlayerView, type RevealView, type TableView } from '../../shared/game';
import type { SpendAction } from './SpendActions';
import { watchStage } from './watchStage';

export type GameView = PlayerView & { table: TableView };

/** `say` and `type` are the title step (the host's answer mode). `good` / `bad`: my result, `swin` / `sbad`: my steal, `reveal`: everyone else. */
export type GameScreen =
  | 'paused'
  | 'wait'
  | 'exch'
  | 'pick'
  | 'skip'
  | 'ask'
  | 'say'
  | 'type'
  | 'good'
  | 'bad'
  | 'steal'
  | 'passed'
  | 'spick'
  | 'sdone'
  | 'osteal'
  | 'ownsteal'
  | 'swin'
  | 'sbad'
  | 'reveal';

/**
 * Whether I may trade 3 tokens for a card now: only on another player's turn, outside the steal window, from 3 tokens
 * and not while the game is paused.
 */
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

    if (turn.step !== 'guessing') {
      return turn.reveal?.outcome === 'right' ? 'good' : 'bad';
    }

    if (turn.ask === 'open') {
      return 'ask';
    }

    if (turn.pickedGap !== null) {
      return view.answerMode === 'voice' ? 'say' : 'type';
    }

    // The skip question exists only on the gap pick, and only while I can pay for it
    return asking === 'skip' && me.tokens >= SKIP_COST ? 'skip' : 'pick';
  }

  if (asking === 'trade' && canTrade(view)) {
    return 'exch';
  }

  switch (watchStage(turn, me.id)) {
    case 'picking':
    case 'typing':
      return 'wait';
    case 'reveal':
      return resultScreen(turn.reveal, me.id);
    case 'stealopen':
      return turn.steal?.passed.includes(me.id) ? 'passed' : 'steal';
    case 'othersteals':
      return 'osteal';
    case 'isteal':
      return 'spick';
    case 'stealdone':
      return 'sdone';
  }
};
