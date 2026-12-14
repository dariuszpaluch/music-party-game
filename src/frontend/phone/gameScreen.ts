import { SKIP_COST, TRADE_COST, type PlayerView, type TableView } from '../../shared/game';
import type { SpendAction } from './SpendActions';
import { watchStage } from './watchStage';

/** A player view of a running game. */
export type GameView = PlayerView & { table: TableView };

/**
 * The screens of the phone during the game (canvas `Phone-Mini`, one `part` per screen). The `legacy*` screens are the
 * ones of today: my title step (`Phone-Turn`), my turn after the lock-in and the reveal of another turn. Later tickets
 * replace them with their own screens. `ask` is "Znasz tytuł i wykonawcę?" after I confirm my gap. The steal window has `steal` (the offer), `passed` (I pressed "Nie kradnę"), `spick` (my gap pick as the thief),
 * `sdone` (my steal waits), `osteal` (someone else steals) and `ownsteal` (my answer is locked, the others may steal).
 */
export type GameScreen =
  | 'paused'
  | 'wait'
  | 'exch'
  | 'pick'
  | 'skip'
  | 'ask'
  | 'legacyMyTurn'
  | 'legacyMine'
  | 'steal'
  | 'passed'
  | 'spick'
  | 'sdone'
  | 'osteal'
  | 'ownsteal'
  | 'legacyReveal';

/**
 * Whether I may trade 3 tokens for a card now: only on another player's turn, outside the steal window, from 3 tokens
 * and not while the game is paused.
 * @param view - The live view of my phone.
 * @returns true when "Wymień 3 żetony na kartę" shows.
 */
export const canTrade = ({ me, table }: GameView): boolean =>
  !table.paused && table.turn.playerId !== me.id && table.turn.step !== 'stealing' && me.tokens >= TRADE_COST;

/**
 * Which screen my phone shows, from the live view (my seat is `view.me`) and the question I opened on the phone.
 * @param view - The live view of my phone.
 * @param asking - The question I opened before I spend tokens (`useSpend`), or null.
 * @returns the screen.
 */
export const gameScreen = (view: GameView, asking: SpendAction | null = null): GameScreen => {
  const { me, table } = view;
  const { turn } = table;
  if (table.paused) return 'paused';
  if (turn.playerId === me.id) {
    if (turn.step === 'stealing') return turn.steal?.thief ? 'osteal' : 'ownsteal';
    if (turn.step !== 'guessing') return 'legacyMine';
    // The skip question exists only on the gap pick, and only while I can pay for it
    if (turn.ask === 'open') return 'ask';
    if (turn.pickedGap !== null) return 'legacyMyTurn';
    return asking === 'skip' && me.tokens >= SKIP_COST ? 'skip' : 'pick';
  }
  if (asking === 'trade' && canTrade(view)) return 'exch';
  switch (watchStage(turn, me.id)) {
    case 'picking':
    case 'typing':
      return 'wait';
    case 'reveal':
      return 'legacyReveal';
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
