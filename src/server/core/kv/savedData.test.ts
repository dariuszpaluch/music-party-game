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

  test('a `to` with a dot moves keys into a new object next to them, also in the copies', () => {
    const moved: DocumentRenames = {
      copies: ['undo.*.snapshot'],
      steps: [
        [
          { key: 'turn.endsAt', to: 'window.at' },
          { key: 'turn.leftMs', to: 'window.left' },
        ],
      ],
    };
    const turn = { endsAt: 5, leftMs: null, step: 'stealing' };
    const read = { step: 'stealing', window: { at: 5, left: null } };

    expect(readSavedData({ turn, undo: [{ snapshot: { turn } }, { snapshot: { turn: {} } }] }, moved)).toEqual({
      turn: read,
      undo: [{ snapshot: { turn: read } }, { snapshot: { turn: {} } }],
    });
    expect(() => readSavedData({ turn: { endsAt: 5, window: { at: 1 } } }, moved)).toThrow(
      'cannot rename endsAt to window.at: window.at is already there',
    );
    expect(() => readSavedData({ turn: { endsAt: 5, window: 1 } }, moved)).toThrow(
      'cannot rename endsAt to window.at: window is not an object',
    );
  });

  test('a missing key gets its value in each object of the path, also in the copies; null and a missing object stay', () => {
    const filled: DocumentRenames = {
      copies: ['undo.*.snapshot'],
      steps: [[{ missing: 'turn.window.ms', value: 15 }]],
    };

    expect(
      readSavedData(
        {
          turn: { window: { at: 5 } },
          undo: [
            { snapshot: { turn: { window: { ms: 9 } } } },
            { snapshot: { turn: { window: null } } },
            { snapshot: { turn: {} } },
          ],
        },
        filled,
      ),
    ).toEqual({
      turn: { window: { at: 5, ms: 15 } },
      undo: [
        { snapshot: { turn: { window: { ms: 9 } } } },
        { snapshot: { turn: { window: null } } },
        { snapshot: { turn: {} } },
      ],
    });
  });

  test('a `to` with more than one dot is refused', () => {
    const deep: DocumentRenames = { steps: [[{ key: 'turn.endsAt', to: 'window.deadline.at' }]] };

    expect(() => readSavedData({ turn: { endsAt: 5 } }, deep)).toThrow(
      'cannot rename endsAt to window.deadline.at: a `to` may have only one dot',
    );
  });

  test('`**` in a path is the key at every depth, also in the copies', () => {
    const cards: DocumentRenames = { copies: ['undo.*.snapshot'], steps: [[{ key: '**.trackId', to: 'spotifyId' }]] };
    const card = (id: string): Record<string, string> => ({ trackId: id, title: 'T' });
    const renamed = (id: string): Record<string, string> => ({ spotifyId: id, title: 'T' });

    expect(
      readSavedData(
        {
          trackId: 'top',
          players: [{ timeline: [card('a')] }],
          table: { deck: [card('b')], lastTrade: { card: card('c') } },
          undo: [{ drawn: [card('d')], snapshot: { table: { droppedCards: [card('e')] } } }],
        },
        cards,
      ),
    ).toEqual({
      spotifyId: 'top',
      players: [{ timeline: [renamed('a')] }],
      table: { deck: [renamed('b')], lastTrade: { card: renamed('c') } },
      undo: [{ drawn: [renamed('d')], snapshot: { table: { droppedCards: [renamed('e')] } } }],
    });
  });

  test('a name used again with a new meaning: only the steps after the save apply', () => {
    const moves: DocumentRenames = {
      copies: ['undo.*.snapshot'],
      steps: [
        [{ value: 'undo.*.move', from: 'answer', to: 'verdict' }],
        [{ value: 'undo.*.move', from: 'lock-in', to: 'answer' }],
      ],
    };

    expect(readSavedData({ undo: [{ move: 'answer' }, { move: 'lock-in' }] }, moves)).toEqual({
      undo: [{ move: 'verdict' }, { move: 'answer' }],
    });
    expect(readSavedData({ dataVersion: 1, data: { undo: [{ move: 'answer' }, { move: 'lock-in' }] } }, moves)).toEqual(
      { undo: [{ move: 'answer' }, { move: 'answer' }] },
    );
  });
});

describe('renames of each kv document', () => {
  test('the table holds every kv document of the app', () => {
    expect(Object.keys(SAVED_RENAMES).sort()).toEqual([
      'collections',
      'game',
      'music',
      'songEdits',
      'spotify-auth',
      'switchedOffSongs',
      'years',
    ]);
  });

  test('game: a rename applies to the game and to each undo step', () => {
    const game: DocumentRenames = {
      copies: SAVED_RENAMES.game.copies,
      steps: [
        [
          { key: 'players.*.token', to: 'playerKey' },
          { value: 'table.turn.step', from: 'placing', to: 'placing' },
          { value: 'undo.*.move', from: 'disable', to: 'omit-song' },
        ],
      ],
    };
    const players = [{ id: 'p1', token: 'secret', tokens: 2 }];
    const table = { turn: { step: 'placing' } };

    expect(readSavedData({ players, table, undo: [{ move: 'disable', snapshot: { players, table } }] }, game)).toEqual({
      players: [{ id: 'p1', playerKey: 'secret', tokens: 2 }],
      table: { turn: { step: 'placing' } },
      undo: [
        {
          move: 'omit-song',
          snapshot: { players: [{ id: 'p1', playerKey: 'secret', tokens: 2 }], table: { turn: { step: 'placing' } } },
        },
      ],
    });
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

  test('switchedOffSongs: a value of the list renames', () => {
    const list: DocumentRenames = { steps: [[{ value: '*', from: 'old-id', to: 'new-id' }]] };

    expect(readSavedData(['old-id', 'kept'], list)).toEqual(['new-id', 'kept']);
  });
});
