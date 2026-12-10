import { startMissing } from './startMissing';

describe('startMissing', () => {
  const ready = {
    spotifyConnected: true,
    speakerPicked: true,
    decksPicked: 2,
    players: 3,
  };

  it('lists nothing when the game can start', () => {
    expect(startMissing(ready)).toEqual([]);
  });

  it('lists everything that is missing, in the order of the screen', () => {
    expect(
      startMissing({
        spotifyConnected: false,
        speakerPicked: false,
        decksPicked: 0,
        players: 0,
      }),
    ).toEqual(['spotify', 'deck', 'players']);
  });

  it('asks for a speaker only when Spotify is connected', () => {
    expect(startMissing({ ...ready, speakerPicked: false })).toEqual(['speaker']);
    expect(startMissing({ ...ready, spotifyConnected: false, speakerPicked: false })).toEqual(['spotify']);
  });

  it('does not blame what is still loading', () => {
    expect(
      startMissing({
        spotifyConnected: undefined,
        speakerPicked: false,
        decksPicked: undefined,
        players: 1,
      }),
    ).toEqual([]);
  });
});
