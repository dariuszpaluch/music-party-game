import { createContext, useContext, useMemo } from 'react';

import { PLAYER_KEY_HEADER, type PlayingTvView, type TableView } from '../../shared/game';
import { HOST_SENDER_PATHS } from '../../shared/hostActions';
import type { Dictionary } from '../shared/i18n';

/** Only a game that runs: a screen gives null in the lobby and after the end. */
export type HostedGame = Pick<PlayingTvView, 'turnId' | 'next' | 'canOmitSong'> & {
  paused: boolean;
  /** `next` does not always say it: with no Card to draw it ends the game, also with nobody left. */
  isNobodyLeft: boolean;
};

export const hostedGameOf = (
  { turnId, next, canOmitSong }: Pick<PlayingTvView, 'turnId' | 'next' | 'canOmitSong'>,
  { paused, order, turnSkip }: TableView,
): HostedGame => ({
  turnId,
  next,
  canOmitSong,
  paused,
  isNobodyLeft: !order.length && !turnSkip.length,
});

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

type HostRequests = {
  /** `address` of a row of `HOST_ACTIONS`. */
  urlOf: (address: string) => string;
  headers: Record<string, string>;
};

/** How this screen sends its host actions. Gives the same object in every render. */
export const useHostRequests = (controls: HostControls): HostRequests => {
  const { sender } = controls;
  const playerKey = controls.sender === 'phoneHost' ? controls.playerKey : null;

  return useMemo(() => {
    const headers: Record<string, string> = playerKey === null ? {} : { [PLAYER_KEY_HEADER]: playerKey };

    return {
      urlOf: (address) => `/api${HOST_SENDER_PATHS[sender]}${address}`,
      headers,
    };
  }, [sender, playerKey]);
};
