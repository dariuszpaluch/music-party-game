import { startMissing } from './startMissing';

describe('startMissing', () => {
  const speaker = { id: 'sonos-salon', name: 'Sonos Salon' };
  const collections = { isSpotifyNeeded: true, picked: ['rock', 'pop'], deckSize: 50 };
  const music = { connected: true, speaker };
  const ready = { collections, music, players: 3 };

  it('lists nothing when the game can start', () => {
    expect(startMissing(ready)).toEqual([]);
  });

  it('lists everything that is missing, in the order of the screen', () => {
    expect(
      startMissing({
        collections: { isSpotifyNeeded: true, picked: [], deckSize: 0 },
        music: { connected: false, speaker: null },
        players: 0,
      }),
    ).toEqual(['spotify', 'collection', 'players']);
  });

  it('asks for a speaker only when Spotify is connected', () => {
    expect(startMissing({ ...ready, music: { connected: true, speaker: null } })).toEqual(['speaker']);
    expect(startMissing({ ...ready, music: { connected: false, speaker: null } })).toEqual(['spotify']);
  });

  it('asks for no Spotify and no speaker when every Song has a file', () => {
    const onlyFiles = { ...ready, collections: { ...collections, isSpotifyNeeded: false } };

    expect(startMissing({ ...onlyFiles, music: { connected: true, speaker: null } })).toEqual([]);
    expect(startMissing({ ...onlyFiles, music: { connected: false, speaker: null } })).toEqual([]);
  });

  it('lists a collection when the deck has no more cards than players, like the server start', () => {
    const withDeck = (deckSize: number) => startMissing({ ...ready, collections: { ...collections, deckSize } });

    expect(withDeck(3)).toEqual(['collection']);
    expect(withDeck(0)).toEqual(['collection']);
    expect(withDeck(4)).toEqual([]);
  });

  it('does not blame what is still loading', () => {
    expect(startMissing({ collections: undefined, music: { connected: false, speaker: null }, players: 1 })).toEqual(
      [],
    );
    expect(startMissing({ ...ready, music: undefined })).toEqual([]);
  });
});
