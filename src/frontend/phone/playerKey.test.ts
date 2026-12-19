/**
 * @jest-environment jsdom
 */
import { readPlayerKey, savePlayerKey } from './playerKey';

const STORAGE = 'music-party-player-key';
const FORMER_STORAGE = 'music-party-seat';

describe('the Player key on the phone', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => jest.restoreAllMocks());

  it('reads the Player key it saved', () => {
    savePlayerKey({ playerId: 'p1', playerKey: 'k1' });

    expect(readPlayerKey()).toEqual({ playerId: 'p1', playerKey: 'k1' });
    expect(JSON.parse(localStorage.getItem(STORAGE) ?? 'null')).toEqual({ playerId: 'p1', playerKey: 'k1' });
  });

  it('reads a Player key saved under the old name, so the phone gets its Player back after the update', () => {
    localStorage.setItem(FORMER_STORAGE, JSON.stringify({ playerId: 'p1', token: 'k1' }));

    expect(readPlayerKey()).toEqual({ playerId: 'p1', playerKey: 'k1' });
  });

  it('moves a Player key from the old name to the new name when it reads it', () => {
    localStorage.setItem(FORMER_STORAGE, JSON.stringify({ playerId: 'p1', token: 'k1' }));

    readPlayerKey();

    expect(localStorage.getItem(FORMER_STORAGE)).toBeNull();
    expect(JSON.parse(localStorage.getItem(STORAGE) ?? 'null')).toEqual({ playerId: 'p1', playerKey: 'k1' });
  });

  it('reads the new name when both names hold a Player key, and clears the old one', () => {
    localStorage.setItem(FORMER_STORAGE, JSON.stringify({ playerId: 'p1', token: 'old' }));
    localStorage.setItem(STORAGE, JSON.stringify({ playerId: 'p2', playerKey: 'new' }));

    expect(readPlayerKey()).toEqual({ playerId: 'p2', playerKey: 'new' });
    expect(localStorage.getItem(FORMER_STORAGE)).toBeNull();
  });

  it('writes only the new name and clears the old one', () => {
    localStorage.setItem(FORMER_STORAGE, JSON.stringify({ playerId: 'p1', token: 'old' }));

    savePlayerKey({ playerId: 'p2', playerKey: 'new' });

    expect(localStorage.getItem(FORMER_STORAGE)).toBeNull();
    expect(readPlayerKey()).toEqual({ playerId: 'p2', playerKey: 'new' });
  });

  it('forgets the Player key under both names', () => {
    localStorage.setItem(FORMER_STORAGE, JSON.stringify({ playerId: 'p1', token: 'old' }));
    savePlayerKey({ playerId: 'p1', playerKey: 'k1' });

    savePlayerKey(undefined);

    expect(readPlayerKey()).toBeUndefined();
    expect({ ...localStorage }).toEqual({});
  });

  it('reports a storage error and does not throw, so the phone keeps playing until a reload', () => {
    const storageError = new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw storageError;
    });
    const reported = jest.fn();
    window.reportError = reported;

    savePlayerKey({ playerId: 'p1', playerKey: 'k1' });

    expect(reported.mock.calls).toEqual([[storageError]]);
  });

  it('has no Player key when the saved value is broken', () => {
    localStorage.setItem(STORAGE, '{"playerId":1}');

    expect(readPlayerKey()).toBeUndefined();
  });
});
