import { deckIsEnough } from '../../shared/game';

/** The order is the order of the texts on the screen. */
export type Missing = 'spotify' | 'speaker' | 'deck' | 'players';

/** The UI only explains: the server checks the same things again on start. `undefined` means the answer has not arrived yet, so it is not reported as missing. */
export const startMissing = (input: {
  spotifyConnected: boolean | undefined;
  speakerPicked: boolean;
  decksPicked: number | undefined;
  deckSize: number | undefined;
  players: number;
}): Missing[] => [
  ...(input.spotifyConnected === false ? (['spotify'] as const) : []),
  // The speaker list needs Spotify, so the speaker is asked for only after the connection
  ...(input.spotifyConnected === true && !input.speakerPicked ? (['speaker'] as const) : []),
  ...(input.decksPicked === 0 || (input.deckSize !== undefined && !deckIsEnough(input.deckSize, input.players))
    ? (['deck'] as const)
    : []),
  ...(input.players === 0 ? (['players'] as const) : []),
];
