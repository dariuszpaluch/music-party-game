import { START_TOKENS, type PublicPlayer } from '../../../shared/game';
import { rankByScore } from '../../../shared/ranking';

const START_CARDS = 1;
const PODIUM_SIZE = 3;

export type PodiumStep<T extends PublicPlayer> = { player: T; place: number };

export type Podium<T extends PublicPlayer> = { steps: PodiumStep<T>[]; leaders: [T, ...T[]] };

const hasScored = ({ timeline, tokens }: PublicPlayer): boolean =>
  timeline.length > START_CARDS || tokens > START_TOKENS;

/**
 * The top three of the Ranking, best first. `null` before the first point of the game (a Card or a Token over the
 * start). `leaders` has every player on 1st place, also when there are more than three.
 */
export const podiumOf = <T extends PublicPlayer>(players: readonly T[]): Podium<T> | null => {
  if (!players.some(hasScored)) {
    return null;
  }

  const ranked = rankByScore(players).flatMap(({ playerId, place }) =>
    players.filter(({ id }) => id === playerId).map((player) => ({ player, place })),
  );
  const [first, ...rest] = ranked;

  if (!first) {
    return null;
  }

  return {
    steps: ranked.slice(0, PODIUM_SIZE),
    leaders: [first.player, ...rest.filter(({ place }) => place === 1).map(({ player }) => player)],
  };
};
