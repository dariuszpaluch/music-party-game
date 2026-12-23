import type { PlayerWithSpends, PublicPlayer, RevealView, TableView, TvView } from '../../../shared/game';
import { revealKind, type RevealKind } from '../../shared/reveal';
import { positionBounds, type PositionBounds } from '../../shared/timeline';

export type GameView = TvView & { table: TableView; turnId: string };

/**
 * The main part of the TV game screen and the data it shows. `nobody`: the active player is not at the table.
 * `revealAnimation` plays once per Reveal; `bounds` is the place of the card on the active player's Timeline.
 */
export type MainScreen =
  | { kind: 'nobody' }
  | { kind: 'turn'; active: PlayerWithSpends }
  | { kind: 'reveal'; active: PlayerWithSpends; reveal: RevealView }
  | {
      kind: 'revealAnimation';
      active: PlayerWithSpends;
      reveal: RevealView;
      animation: RevealKind;
      thief: PublicPlayer | undefined;
      bounds: PositionBounds;
    };

/** `shownTurnId`: the Turn whose Reveal animation the TV has already played. */
export const mainScreen = ({ table: { turn }, players }: GameView, shownTurnId: string | null): MainScreen => {
  const active = players.find(({ id }) => id === turn.playerId);

  if (!active) {
    return { kind: 'nobody' };
  }

  const { reveal } = turn;

  if (!reveal) {
    return { kind: 'turn', active };
  }

  const animation = revealKind(reveal);

  if (!animation || reveal.turnId === shownTurnId) {
    return { kind: 'reveal', active, reveal };
  }

  const position = turn.position ?? 0;
  const timelineWithoutLandedCard =
    reveal.outcome === 'right' ? active.timeline.filter((_, i) => i !== position) : active.timeline;

  return {
    kind: 'revealAnimation',
    active,
    reveal,
    animation,
    thief: players.find(({ id }) => id === reveal.stolenBy),
    bounds: positionBounds(timelineWithoutLandedCard, position),
  };
};
