import type {
  AnsweredRevealView,
  PlacingTurnView,
  PlayerWithSpends,
  PlayingTvView,
  PublicPlayer,
  RevealResult,
  StealingTurnView,
} from '../../../shared/game';
import { revealKind, type RevealKind } from '../../shared/reveal';
import { positionBounds, type PositionBounds } from '../../shared/timeline';

/**
 * The main part of the TV game screen and the data it shows. `nobody`: the active player is not at the table.
 * `revealAnimation` plays once per Reveal, and never for a Turn that ended with no Answer (the card just drops).
 * `bounds` is the place of the card on the active player's Timeline.
 */
export type MainScreen =
  | { kind: 'nobody' }
  | { kind: 'turn'; active: PlayerWithSpends; turn: PlacingTurnView | StealingTurnView }
  | ({ kind: 'reveal'; active: PlayerWithSpends } & RevealResult)
  | {
      kind: 'revealAnimation';
      active: PlayerWithSpends;
      reveal: AnsweredRevealView;
      animation: RevealKind;
      thief: PublicPlayer | undefined;
      bounds: PositionBounds;
    };

/** `shownTurnId`: the Turn whose Reveal animation the TV has already played. */
export const mainScreen = ({ table: { turn }, players }: PlayingTvView, shownTurnId: string | null): MainScreen => {
  const active = players.find(({ id }) => id === turn.playerId);

  if (!active) {
    return { kind: 'nobody' };
  }

  if (turn.step !== 'revealed') {
    return { kind: 'turn', active, turn };
  }

  if (turn.position === null) {
    return { kind: 'reveal', active, position: turn.position, reveal: turn.reveal };
  }

  const { position, reveal } = turn;

  if (reveal.turnId === shownTurnId) {
    return { kind: 'reveal', active, position, reveal };
  }

  const timelineWithoutLandedCard =
    reveal.outcome === 'right' ? active.timeline.filter((_, i) => i !== position) : active.timeline;

  return {
    kind: 'revealAnimation',
    active,
    reveal,
    animation: revealKind(reveal),
    thief: players.find(({ id }) => id === reveal.stolenBy),
    bounds: positionBounds(timelineWithoutLandedCard, position),
  };
};
