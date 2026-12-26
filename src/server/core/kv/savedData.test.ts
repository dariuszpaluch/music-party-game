import { readSavedData, SAVED_RENAMES, toSavedData, type DocumentRenames } from './savedData';

const renames: DocumentRenames = { steps: [[{ key: 'table.pending', to: 'turnSkip' }]] };

describe('readSavedData', () => {
  test('an old document reads with the new key', () => {
    expect(readSavedData({ table: { pending: ['p1'], round: 2 } }, renames)).toEqual({
      table: { turnSkip: ['p1'], round: 2 },
    });
  });

  test('a document saved by the current version reads unchanged', () => {
    const saved = toSavedData({ table: { pending: ['kept'] } }, renames);

    expect(readSavedData(saved, renames)).toEqual({ table: { pending: ['kept'] } });
  });

  test('a document with no steps is stored and read as it is', () => {
    const value = { picked: ['fx-oldies'] };

    expect(toSavedData(value, { steps: [] })).toBe(value);
    expect(readSavedData(value, { steps: [] })).toBe(value);
  });

  test('the reader leaves the stored value as it is', () => {
    const raw = { table: { pending: ['p1'] } };
    readSavedData(raw, renames);

    expect(raw).toEqual({ table: { pending: ['p1'] } });
  });

  test('a version newer than the steps of this build is refused', () => {
    expect(() => readSavedData({ dataVersion: 2, data: { table: { pending: [] } } }, renames)).toThrow(
      'dataVersion 2 is not a whole number from 0 to 1',
    );
  });

  test.each([-1, 0.5, '1', null])('a dataVersion of %p is refused', (dataVersion) => {
    expect(() => readSavedData({ dataVersion, data: {} }, renames)).toThrow('is not a whole number from 0 to 1');
  });

  test('a rename onto a key that is already there is refused', () => {
    expect(() => readSavedData({ table: { pending: ['p1'], turnSkip: [] } }, renames)).toThrow(
      'cannot rename pending to turnSkip: turnSkip is already there',
    );
  });

  test('a name used again with a new meaning: only the steps after the save apply', () => {
    const moves: DocumentRenames = {
      steps: [
        [{ value: '*.move', from: 'answer', to: 'verdict' }],
        [{ value: '*.move', from: 'lock-in', to: 'answer' }],
      ],
    };
    const saved = [{ move: 'answer' }, { move: 'lock-in' }];

    expect(readSavedData(saved, moves)).toEqual([{ move: 'verdict' }, { move: 'answer' }]);
    expect(readSavedData({ dataVersion: 1, data: saved }, moves)).toEqual([{ move: 'answer' }, { move: 'answer' }]);
  });

  test('a document with an oldest version is saved with it, and an older or a newer value is refused', () => {
    const resettable: DocumentRenames = { oldestVersion: 3, steps: [] };

    expect(toSavedData({ round: 2 }, resettable)).toEqual({ dataVersion: 3, data: { round: 2 } });
    expect(readSavedData({ dataVersion: 3, data: { round: 2 } }, resettable)).toEqual({ round: 2 });

    for (const saved of [{ round: 2 }, { dataVersion: 2, data: {} }, { dataVersion: 4, data: {} }]) {
      expect(() => readSavedData(saved, resettable)).toThrow('is not a whole number from 3 to 3');
    }
  });
});

describe('renames of each kv document', () => {
  test('the table holds every kv document of the app', () => {
    expect(Object.keys(SAVED_RENAMES).sort()).toEqual([
      'collections',
      'game',
      'music',
      'playHistory',
      'songEdits',
      'spotify-auth',
      'switchedOffSongs',
      'yearCheck',
      'years',
    ]);
  });

  test('collections, music: a key at the top renames', () => {
    const renamed: DocumentRenames = { steps: [[{ key: 'lowVolume', to: 'quietVolume' }]] };

    expect(readSavedData({ volume: 60, lowVolume: 20 }, renamed)).toEqual({ volume: 60, quietVolume: 20 });
  });

  test('songEdits, years: a rename applies to the entry of each Spotify id', () => {
    const years: DocumentRenames = {
      steps: [
        [
          { key: '*.mbYear', to: 'originalYear' },
          { value: '*.reason', from: 'later-than-csv', to: 'later-than-collection' },
        ],
      ],
    };

    expect(
      readSavedData({ A1: { mbYear: 1973, year: 1980, status: 'unsure', reason: 'later-than-csv' } }, years),
    ).toEqual({
      A1: { originalYear: 1973, year: 1980, status: 'unsure', reason: 'later-than-collection' },
    });
  });

  test('game: the undo step of a repeated Turn becomes a Skip, so the saved game still opens', () => {
    const { oldestVersion } = SAVED_RENAMES.game;
    const saved = { dataVersion: oldestVersion, data: { undo: [{ move: 'repeat-turn' }, { move: 'next' }] } };

    expect(readSavedData(saved, SAVED_RENAMES.game)).toEqual({ undo: [{ move: 'skip' }, { move: 'next' }] });
  });

  test('switchedOffSongs: a value of the list renames', () => {
    const list: DocumentRenames = { steps: [[{ value: '*', from: 'old-id', to: 'new-id' }]] };

    expect(readSavedData(['old-id', 'kept'], list)).toEqual(['new-id', 'kept']);
  });
});
