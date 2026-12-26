import { startMissing } from './startMissing';

describe('startMissing', () => {
  const ready = {
    isSpotifyNeeded: true,
    spotifyConnected: true,
    speakerPicked: true,
    collectionsPicked: 2,
    deckSize: 50,
    players: 3,
  };

  it('lists nothing when the game can start', () => {
    expect(startMissing(ready)).toEqual([]);
  });

  it('lists everything that is missing, in the order of the screen', () => {
    expect(
      startMissing({
        isSpotifyNeeded: true,
        spotifyConnected: false,
        speakerPicked: false,
        collectionsPicked: 0,
        deckSize: 0,
        players: 0,
      }),
    ).toEqual(['spotify', 'collection', 'players']);
  });

  it('asks for a speaker only when Spotify is connected', () => {
    expect(startMissing({ ...ready, speakerPicked: false })).toEqual(['speaker']);
    expect(startMissing({ ...ready, spotifyConnected: false, speakerPicked: false })).toEqual(['spotify']);
  });

  it('asks for no Spotify and no speaker when every Song has a file', () => {
    const onlyFiles = { ...ready, isSpotifyNeeded: false, speakerPicked: false };

    expect(startMissing(onlyFiles)).toEqual([]);
    expect(startMissing({ ...onlyFiles, spotifyConnected: false })).toEqual([]);
  });

  it('lists a collection when the deck has no more cards than players, like the server start', () => {
    expect(startMissing({ ...ready, deckSize: 3, players: 3 })).toEqual(['collection']);
    expect(startMissing({ ...ready, deckSize: 0 })).toEqual(['collection']);
    expect(startMissing({ ...ready, deckSize: 4, players: 3 })).toEqual([]);
  });

  it('does not blame what is still loading', () => {
    expect(
      startMissing({
        isSpotifyNeeded: undefined,
        spotifyConnected: false,
        speakerPicked: false,
        collectionsPicked: undefined,
        deckSize: undefined,
        players: 1,
      }),
    ).toEqual([]);
  });
});
