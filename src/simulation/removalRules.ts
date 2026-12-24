import { isDeepStrictEqual } from 'util';

import type { GameState, Player, Table } from '../server/game/state';
import { MAX_TOKENS, STEAL_COST } from '../shared/game';
import { queueIds, type Sent } from './harness';
import { countPlayerCase } from './playerRules';
import { endsWindowEarly } from './reveals';
import { tokensOf } from './tokenRules';

type Removal = { gone: Player; before: GameState; after: GameState };
type RunningRemoval = { gone: Player; was: Table; now: Table };

const cardIds = (cards: readonly { spotifyId: string }[]): string[] => cards.map(({ spotifyId }) => spotifyId);
const without = (ids: readonly string[], gone: Player): string[] => ids.filter((id) => id !== gone.id);

const wasActive = (gone: Player, table: Table | null): boolean => table?.turn.playerId === gone.id;

const paidForUnplayedSteal = ({ gone, before: { table } }: Removal): string[] => {
  if (!table || !wasActive(gone, table) || table.turn.step !== 'stealing') {
    return [];
  }

  const { steals, thief } = table.turn;

  return [...steals.map(({ playerId }) => playerId), ...(thief?.selecting ? [thief.playerId] : [])];
};

const withoutPlayer = ({ gone, before }: Removal): GameState => {
  const players = before.players.filter(({ id }) => id !== gone.id);

  return before.phase === 'playing'
    ? {
        ...before,
        players,
        table: { ...before.table, droppedCards: [...before.table.droppedCards, ...gone.timeline] },
      }
    : { ...before, players };
};

const playerIsOut = ({ gone, after }: Removal): void => {
  if (after.players.some(({ id }) => id === gone.id)) {
    throw new Error('the player is still in the game');
  }
};

const playerIsRemembered = ({ gone, after }: Removal): void => {
  if (!after.removed.some(({ id, playerKey }) => id === gone.id && playerKey === gone.playerKey)) {
    throw new Error('the removed player is not remembered');
  }
};

const undoStepsAreCleared = ({ after }: Removal): void => {
  if (after.undo.length) {
    throw new Error('the removal left undo steps');
  }
};

const onlyUnplayedStealsAreRefunded = (removal: Removal): void => {
  const { gone, before, after } = removal;
  const refunded = paidForUnplayedSteal(removal);

  for (const { id, tokens } of before.players.filter((player) => player.id !== gone.id)) {
    const want = Math.min(MAX_TOKENS, tokens + (refunded.includes(id) ? STEAL_COST : 0));

    if (tokensOf(after, id) !== want) {
      throw new Error(`${id} has ${tokensOf(after, id)} tokens after the removal, not ${want}`);
    }
  }
};

const othersKeepTheirCards = ({ gone, before, after }: Removal): void => {
  for (const { id, timeline } of before.players.filter((player) => player.id !== gone.id)) {
    if (!isDeepStrictEqual(after.players.find((player) => player.id === id)?.timeline, timeline)) {
      throw new Error(`the cards of ${id} changed`);
    }
  }
};

const earlierDroppedCardsStay = ({ was, now }: RunningRemoval): void => {
  if (!isDeepStrictEqual(cardIds(now.droppedCards.slice(0, was.droppedCards.length)), cardIds(was.droppedCards))) {
    throw new Error('Dropped cards were lost');
  }
};

const cardsOfThePlayerAreDropped = ({ gone, was, now }: RunningRemoval): void => {
  const isCardOpen = wasActive(gone, was) && (was.turn.step === 'placing' || was.turn.step === 'stealing');
  const want = cardIds([...gone.timeline, ...(isCardOpen ? [was.turn.card] : [])]).sort();
  const dropped = cardIds(now.droppedCards.slice(was.droppedCards.length));

  if (!isDeepStrictEqual([...dropped].sort(), want)) {
    throw new Error(`the new Dropped cards are ${dropped}, not ${want}`);
  }
};

const tieBreakLosesOnlyThePlayer = ({ gone, was, now }: RunningRemoval): void => {
  const stillTied = without(was.tieBreak ?? [], gone);

  if (now.round === was.round && !isDeepStrictEqual(now.tieBreak, stillTied.length ? stillTied : null)) {
    throw new Error(`the tie-break is ${JSON.stringify(now.tieBreak)} after the removal, not of ${stillTied}`);
  }
};

const turnAndDeckStay = ({ was, now }: RunningRemoval): void => {
  if (
    !isDeepStrictEqual(now.turn, was.turn) ||
    now.paused !== was.paused ||
    queueIds(now).length !== queueIds(was).length
  ) {
    throw new Error('the removal of another player changed the turn or the deck');
  }
};

const orderLosesOnlyThePlayer = ({ gone, was, now }: RunningRemoval): void => {
  if (
    !isDeepStrictEqual(now.order, without(was.order, gone)) ||
    !isDeepStrictEqual(now.turnSkip, without(was.turnSkip, gone))
  ) {
    throw new Error('the order is wrong after the removal');
  }
};

const turnWaitsForAPlayer = ({ now }: RunningRemoval): void => {
  if (now.order.length || now.turn.step !== 'revealed' || now.turn.outcome !== 'ended') {
    throw new Error('nobody is left, but the turn does not wait');
  }
};

const nextTurnHasANewCard = ({ was, now }: RunningRemoval): void => {
  if (now.turn.step !== 'placing' || now.paused || now.turn.card.spotifyId !== was.deck[0]?.spotifyId) {
    throw new Error(`the next turn is ${now.turn.step} with ${now.turn.card.spotifyId}, not a new card to place`);
  }
};

const nextPlayerPlaysOutsideTieBreak = ({ gone, was, now }: RunningRemoval): void => {
  if (without(was.tieBreak ?? [], gone).length || now.tieBreak) {
    return;
  }

  const nextInRound = was.order[was.order.indexOf(gone.id) + 1];
  const [firstOfNewRound] = without([...was.order, ...was.turnSkip], gone);
  const want = nextInRound ?? firstOfNewRound;

  if (now.turn.playerId !== want) {
    throw new Error(`the next player is ${now.turn.playerId}, not ${want}`);
  }
};

const activePlayerIsInTheOrder = ({ now }: RunningRemoval): void => {
  if (!now.order.includes(now.turn.playerId)) {
    throw new Error('the active player is not in the order');
  }
};

/**
 * A removal must take one player out and no one else. The thieves who paid for a steal that is not played get their
 * token back only when the active player goes in the window. When the active player goes, the next one starts with a
 * new card, or nobody is left and the turn waits. When another player goes, the turn stays, except in a steal window that
 * loses its last player who can steal: then the card is revealed.
 */
export const removeChange =
  (id: string): NonNullable<Sent['changes']> =>
  (before, after) => {
    const gone = before.players.find((player) => player.id === id);

    if (!gone) {
      throw new Error('simulator: the removed player was not in the game');
    }

    const removal: Removal = { gone, before, after };
    playerIsOut(removal);
    playerIsRemembered(removal);
    undoStepsAreCleared(removal);

    if (endsWindowEarly(withoutPlayer(removal), after, 'removal')) {
      return;
    }

    onlyUnplayedStealsAreRefunded(removal);
    othersKeepTheirCards(removal);

    if (paidForUnplayedSteal(removal).length) {
      countPlayerCase('refundInWindow');
    }

    if (!before.table || !after.table) {
      return;
    }

    const running: RunningRemoval = { gone, was: before.table, now: after.table };
    earlierDroppedCardsStay(running);
    cardsOfThePlayerAreDropped(running);

    if (after.phase === 'ended') {
      return;
    }

    tieBreakLosesOnlyThePlayer(running);

    if (!wasActive(gone, before.table)) {
      turnAndDeckStay(running);
      orderLosesOnlyThePlayer(running);

      return;
    }

    if (!without([...before.table.order, ...before.table.turnSkip], gone).length) {
      turnWaitsForAPlayer(running);

      return;
    }

    nextTurnHasANewCard(running);
    nextPlayerPlaysOutsideTieBreak(running);
    activePlayerIsInTheOrder(running);
  };
