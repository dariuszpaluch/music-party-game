import { useEffect, useRef, useState } from 'react';

import type { PlayingPlayerView } from '../../shared/game';
import type { PlayerMove } from '../../shared/moves';
import type { GameProblem } from '../shared/i18n';
import { useAction } from '../shared/useAction';
import { sendMove, usePlayerKey } from './usePlayerActions';

const REQUEST_LIMIT_MS = 4_000;

type SelectionMoves = {
  select: (position: number) => PlayerMove;
  confirm: (position: number) => PlayerMove;
  selectionOf: (view: PlayingPlayerView) => number | null;
  /** The refusals of a tap that comes after the Confirmed selection: its view is on its way, so they show no problem. */
  afterConfirm: readonly GameProblem[];
};

/** The Active player selects for the Turn. */
export const TURN_MOVES: SelectionMoves = {
  select: (position) => ({ name: 'select', position }),
  confirm: (position) => ({ name: 'confirm', position }),
  selectionOf: (view) => view.selection,
  afterConfirm: ['already-confirmed'],
};

/** The Thief selects for the Steal. */
export const STEAL_MOVES: SelectionMoves = {
  select: (position) => ({ name: 'selectSteal', position }),
  confirm: (position) => ({ name: 'confirmSteal', position }),
  selectionOf: ({ table: { turn } }) => (turn.step === 'stealing' ? (turn.steal.thief?.selection ?? null) : null),
  afterConfirm: ['already-stole', 'not-stealing'],
};

/**
 * My Selection and its Confirmed selection. The taps go one at a time, and a newer tap replaces the one that waits.
 * `confirm` carries its own Position, so it drops the taps and goes at once. `position` is the last tap until the server
 * answers, then the Selection of the last view. A request without an answer fails after `REQUEST_LIMIT_MS`.
 * Use it for one Card: a new Card needs a new `key`.
 */
export const useSelection = (
  view: PlayingPlayerView,
  moves: SelectionMoves,
): {
  position: number | null;
  problem: GameProblem | null;
  isConfirming: boolean;
  select: (position: number) => void;
  confirm: () => void;
} => {
  const playerKey = usePlayerKey();
  const [tap, setTap] = useState<number | null>(null);
  const [tapProblem, setTapProblem] = useState<GameProblem | null>(null);
  const confirmAction = useAction();
  const waitingTap = useRef<number | null>(null);
  const request = useRef<AbortController | null>(null);
  const lastView = useRef(view);
  const position = tap ?? moves.selectionOf(view);

  useEffect(() => {
    lastView.current = view;

    if (!request.current) {
      setTap(null);
    }
  }, [view]);

  useEffect(
    () => () => {
      waitingTap.current = null;
    },
    [],
  );

  const send = async (action: PlayerMove): Promise<GameProblem | null> => {
    const own = new AbortController();
    const viewBefore = lastView.current;
    request.current = own;
    const timer = setTimeout(() => own.abort(), REQUEST_LIMIT_MS);
    const problem = await sendMove(playerKey, action, own.signal);
    clearTimeout(timer);
    const isReplacedByConfirm = request.current !== own;

    if (isReplacedByConfirm) {
      return null;
    }

    request.current = null;
    const next = waitingTap.current;

    if (next !== null) {
      waitingTap.current = null;

      return send(moves.select(next));
    }

    const hasViewAfterTap = lastView.current !== viewBefore;

    if (problem !== null || hasViewAfterTap) {
      setTap(null);
    }

    return problem;
  };

  const select = (next: number): void => {
    setTap(next);
    setTapProblem(null);
    confirmAction.clear();

    if (request.current) {
      waitingTap.current = next;

      return;
    }

    void send(moves.select(next)).then((problem) =>
      setTapProblem(problem !== null && moves.afterConfirm.includes(problem) ? null : problem),
    );
  };

  const confirm = (): void => {
    if (position === null) {
      return;
    }

    void confirmAction.run(() => {
      waitingTap.current = null;
      request.current?.abort();
      setTap(position);
      setTapProblem(null);

      return send(moves.confirm(position));
    });
  };

  return {
    position,
    problem: confirmAction.problem ?? tapProblem,
    isConfirming: confirmAction.sending,
    select,
    confirm,
  };
};
