import type { CollectionPickStatus } from '../../../shared/collections';
import { deckIsEnough } from '../../../shared/game';
import type { MusicStatus } from '../../../shared/music';

export type Missing = 'spotify' | 'speaker' | 'collection' | 'players';

/** In the order of the texts on the screen. What is undefined has not arrived yet, so it is not reported as missing. */
export const startMissing = ({
  collections,
  music,
  players,
}: {
  collections: Pick<CollectionPickStatus, 'isSpotifyNeeded' | 'picked' | 'deckSize'> | undefined;
  music: Pick<MusicStatus, 'connected' | 'speaker'> | undefined;
  players: number;
}): Missing[] => {
  const isSpotifyNeeded = collections?.isSpotifyNeeded;
  const isDeckTooSmall = collections && (!collections.picked.length || !deckIsEnough(collections.deckSize, players));

  return [
    ...(isSpotifyNeeded && music && !music.connected ? (['spotify'] as const) : []),
    ...(isSpotifyNeeded && music?.connected && !music.speaker ? (['speaker'] as const) : []),
    ...(isDeckTooSmall ? (['collection'] as const) : []),
    ...(players === 0 ? (['players'] as const) : []),
  ];
};
