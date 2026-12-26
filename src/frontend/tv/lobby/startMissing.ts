import { deckIsEnough } from '../../../shared/game';

export type Missing = 'spotify' | 'speaker' | 'collection' | 'players';

/** In the order of the texts on the screen. `undefined` means the answer has not arrived yet, so it is not reported as missing. */
export const startMissing = (input: {
  /** A Song of the picked Collections has no Song file. */
  isSpotifyNeeded: boolean | undefined;
  spotifyConnected: boolean | undefined;
  speakerPicked: boolean;
  collectionsPicked: number | undefined;
  deckSize: number | undefined;
  players: number;
}): Missing[] => [
  ...(input.isSpotifyNeeded && input.spotifyConnected === false ? (['spotify'] as const) : []),
  ...(input.isSpotifyNeeded && input.spotifyConnected && !input.speakerPicked ? (['speaker'] as const) : []),
  ...(input.collectionsPicked === 0 || (input.deckSize !== undefined && !deckIsEnough(input.deckSize, input.players))
    ? (['collection'] as const)
    : []),
  ...(input.players === 0 ? (['players'] as const) : []),
];
