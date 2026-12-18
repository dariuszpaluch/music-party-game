import { deckIsEnough } from '../../shared/game';

export type Missing = 'spotify' | 'speaker' | 'deck' | 'players';

/** In the order of the texts on the screen. `undefined` means the answer has not arrived yet, so it is not reported as missing. */
export const startMissing = (input: {
  spotifyConnected: boolean | undefined;
  speakerPicked: boolean;
  decksPicked: number | undefined;
  deckSize: number | undefined;
  players: number;
}): Missing[] => [
  ...(input.spotifyConnected === false ? (['spotify'] as const) : []),
  ...(input.spotifyConnected === true && !input.speakerPicked ? (['speaker'] as const) : []),
  ...(input.decksPicked === 0 || (input.deckSize !== undefined && !deckIsEnough(input.deckSize, input.players))
    ? (['deck'] as const)
    : []),
  ...(input.players === 0 ? (['players'] as const) : []),
];
