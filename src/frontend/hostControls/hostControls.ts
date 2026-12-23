import { createContext, useContext } from 'react';

import type { PlayingTvView, TableView } from '../../shared/game';
import type { Dictionary } from '../shared/i18n';

/** The running game that the screen shows now, as the view of the server says. */
export type HostedGame = Pick<PlayingTvView, 'turnId' | 'next' | 'canChangeSong'> & {
  paused: boolean;
  /** `next` does not always say it: with no Card to draw it ends the game, also with nobody left. */
  isNobodyLeft: boolean;
};

export const hostedGameOf = (
  { turnId, next, canChangeSong }: Pick<PlayingTvView, 'turnId' | 'next' | 'canChangeSong'>,
  { paused, order, turnSkip }: TableView,
): HostedGame => ({
  turnId,
  next,
  canChangeSong,
  paused,
  isNobodyLeft: !order.length && !turnSkip.length,
});

/** `game` is null when no game runs: in the lobby and after the end. */
type ScreenOfHost = { t: Dictionary; game: HostedGame | null };

export type TvControls = ScreenOfHost & { sender: 'tv' };
export type HostControls = TvControls | (ScreenOfHost & { sender: 'phoneHost'; playerKey: string });

/** The TV and the phone of the Phone host each provide it once. Null: this screen may not send host actions. */
export const HostControlsContext = createContext<HostControls | null>(null);

/** @throws when no screen above provides the `HostControlsContext`. */
export const useHostControls = (): HostControls => {
  const controls = useContext(HostControlsContext);

  if (!controls) {
    throw new Error('A host control needs a HostControlsContext: it has no sender');
  }

  return controls;
};
