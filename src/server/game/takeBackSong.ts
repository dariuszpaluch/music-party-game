import { STEAL_COST } from '../../shared/game';
import { addTokens, changePlayer } from './players';
import type { Card, Player, PlayingGame, Turn } from './state';

/** The players who paid for a Steal in this Turn, each one once. */
const stealPayers = (turn: Turn): Set<string> => {
  if (turn.step === 'placing' || !turn.answer) {
    return new Set();
  }

  const lastThief = turn.step === 'stealing' ? turn.thief?.playerId : turn.timedOutThief;

  return new Set([...turn.steals.map(({ playerId }) => playerId), ...(lastThief ? [lastThief] : [])]);
};

const withoutCard = (player: Player, { spotifyId }: Card): Player => ({
  ...player,
  timeline: player.timeline.filter((card) => card.spotifyId !== spotifyId),
});

/** Takes the Card of the reveal from the player who got it, and lowers the count that the reveal raised. */
const takeBackCard = (state: PlayingGame): PlayingGame => {
  const { turn } = state.table;

  if (turn.step !== 'revealed') {
    return state;
  }

  if (turn.outcome === 'right') {
    return changePlayer(state, turn.playerId, (player) => ({
      ...withoutCard(player, turn.card),
      stats: { ...player.stats, right: player.stats.right - 1 },
    }));
  }

  return turn.answer && turn.stolenBy
    ? changePlayer(state, turn.stolenBy, (player) => ({
        ...withoutCard(player, turn.card),
        stats: { ...player.stats, steals: player.stats.steals - 1 },
      }))
    : state;
};

/**
 * Takes back what the Song of the Turn gave and cost: the Card on a Timeline, the Token from the Verdict and the Tokens of
 * the Steals. The Turn itself stays. A Trade made while the Song played stays too, so a player who already spent the
 * Token from the Verdict on it keeps 0 Tokens.
 */
export const takeBackSong = (state: PlayingGame): PlayingGame => {
  const { turn, droppedCards } = state.table;
  const refunded = [...stealPayers(turn)].reduce(
    (game, playerId) => changePlayer(game, playerId, (player) => addTokens(player, STEAL_COST)),
    takeBackCard(state),
  );
  const settled = turn.answer?.tokenGranted
    ? changePlayer(refunded, turn.playerId, (player) => addTokens(player, -1))
    : refunded;

  return {
    ...settled,
    table: {
      ...settled.table,
      droppedCards: droppedCards.filter(({ spotifyId }) => spotifyId !== turn.card.spotifyId),
    },
  };
};
