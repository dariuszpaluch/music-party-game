import { KvDocument } from './KvDocument';
import { KvStore } from './KvStore';
import type { DocumentRenames } from './savedData';

describe('KvDocument', () => {
  let store: KvStore;
  const schema = {
    parse(raw: unknown): number {
      if (typeof raw !== 'number') {
        throw new Error('expected number');
      }

      return raw;
    },
  };
  let document: KvDocument<number>;

  beforeEach(() => {
    store = new KvStore(':memory:');
    document = new KvDocument(store, 'years', schema, () => 0, { steps: [] });
  });
  afterEach(() => {
    jest.restoreAllMocks();
    store.close();
  });

  test('get returns defaults for a missing key and does not write', async () => {
    expect(await document.get()).toBe(0);
    expect(await store.get('years')).toBeNull();
  });

  test('get parses the stored value once and caches it', async () => {
    await store.put('years', 4);
    const parse = jest.spyOn(schema, 'parse');
    expect(await document.get()).toBe(4);
    expect(await document.get()).toBe(4);
    expect(parse).toHaveBeenCalledTimes(1);
  });

  test('concurrent first gets share one read', async () => {
    const read = jest.spyOn(store, 'get');
    expect(await Promise.all([document.get(), document.get()])).toEqual([0, 0]);
    expect(read).toHaveBeenCalledTimes(1);
  });

  test('get throws "<key> is invalid" for a value the schema rejects and does not cache it', async () => {
    await store.put('years', 'broken');
    await expect(document.get()).rejects.toThrow('years is invalid: expected number');
    await store.put('years', 8);
    expect(await document.get()).toBe(8);
  });

  test('update rejects an invalid stored value and leaves the row and version unchanged', async () => {
    await store.put('years', 'broken');
    const stored = await store.get('years');
    const change = jest.fn((current: number) => current + 1);
    await expect(document.update(change)).rejects.toThrow('years is invalid: expected number');
    expect(change).not.toHaveBeenCalled();
    expect(await store.get('years')).toEqual(stored);
  });

  test('concurrent first gets share a failed read and a later get retries', async () => {
    const read = jest.spyOn(store, 'get').mockRejectedValueOnce(new Error('read failed'));
    const results = await Promise.allSettled([document.get(), document.get()]);
    expect(results.map((result) => result.status)).toEqual(['rejected', 'rejected']);
    expect(read).toHaveBeenCalledTimes(1);
    expect(await document.get()).toBe(0);
    expect(read).toHaveBeenCalledTimes(2);
  });

  test('a get after a queued set observes that set even while a first get still waits', async () => {
    const first = document.get();
    const write = document.set(7);
    const last = document.get();
    expect(await first).toBe(0);
    await write;
    expect(await last).toBe(7);
  });

  test('set writes the value and later gets return it', async () => {
    await document.set(2);
    expect(await document.get()).toBe(2);
    expect(await store.get('years')).toMatchObject({ value: 2 });
  });

  test('two updates without await both land in call order', async () => {
    const first = document.update((current) => current + 2);
    const second = document.update((current) => current * 3);
    expect(await Promise.all([first, second])).toEqual([2, 6]);
    expect(await store.get('years')).toMatchObject({ value: 6, version: 2 });
  });

  test('a failed write rejects and keeps the previous value in memory, then the chain recovers', async () => {
    await document.set(5);
    jest.spyOn(store, 'put').mockRejectedValueOnce(new Error('disk full'));
    await expect(document.set(9)).rejects.toThrow('disk full');
    expect(await document.get()).toBe(5);
    expect(await store.get('years')).toMatchObject({ value: 5 });
    expect(await document.update((current) => current + 1)).toBe(6);
    expect(await store.get('years')).toMatchObject({ value: 6 });
  });

  test('an in-place object update with a failed write leaves memory unchanged and no phantom changes', async () => {
    const objectDocument = new KvDocument<{ songs: string[] }>(
      store,
      'songEdits',
      { parse: (raw) => raw as { songs: string[] } },
      () => ({ songs: [] }),
    );
    await objectDocument.set({ songs: ['a'] });
    jest.spyOn(store, 'put').mockRejectedValueOnce(new Error('disk full'));

    await expect(
      objectDocument.update((current) => {
        current.songs.push('phantom lunch');

        return current;
      }),
    ).rejects.toThrow('disk full');
    expect(await objectDocument.get()).toEqual({ songs: ['a'] });
    expect(await store.get('songEdits')).toMatchObject({ value: { songs: ['a'] } });

    expect(
      await objectDocument.update((current) => {
        current.songs.push('b');

        return current;
      }),
    ).toEqual({ songs: ['a', 'b'] });
    expect(await objectDocument.get()).toEqual({ songs: ['a', 'b'] });
    expect(await store.get('songEdits')).toMatchObject({ value: { songs: ['a', 'b'] }, version: 2 });
  });

  test('set and update share call order even before the first read', async () => {
    const first = document.set(3);
    const second = document.update((current) => current + 4);
    const third = document.set(10);
    const fourth = document.update((current) => current * 2);
    await Promise.all([first, second, third, fourth]);
    expect(await document.get()).toBe(20);
    expect(await store.get('years')).toMatchObject({ value: 20, version: 4 });
  });

  test('an update with a failed write does not break the next queued update', async () => {
    await document.set(5);
    jest.spyOn(store, 'put').mockRejectedValueOnce(new Error('disk full'));
    const failed = document.update((current) => current + 100);
    const next = document.update((current) => current + 2);
    await expect(failed).rejects.toThrow('disk full');
    expect(await next).toBe(7);
    expect(await store.get('years')).toMatchObject({ value: 7 });
  });

  describe('old saved data', () => {
    const settingsSchema = {
      parse(raw: unknown): { quietVolume: number } {
        if (typeof raw !== 'object' || raw === null || !('quietVolume' in raw) || typeof raw.quietVolume !== 'number') {
          throw new Error('expected quietVolume');
        }

        return { quietVolume: raw.quietVolume };
      },
    };
    const renames: DocumentRenames = { formerKey: 'sound', steps: [[{ key: 'lowVolume', to: 'quietVolume' }]] };
    const settingsDocument = () => new KvDocument(store, 'music', settingsSchema, () => ({ quietVolume: 0 }), renames);

    test('an old value reads with the new key, and a write saves it with its version', async () => {
      await store.put('music', { lowVolume: 20 });
      const settings = settingsDocument();
      expect(await settings.get()).toEqual({ quietVolume: 20 });
      await settings.update((current) => current);
      expect(await store.get('music')).toMatchObject({ value: { dataVersion: 1, data: { quietVolume: 20 } } });
      expect(await settingsDocument().get()).toEqual({ quietVolume: 20 });
    });

    test('a document without a value under its key reads its former key', async () => {
      await store.put('sound', { lowVolume: 30 });
      expect(await settingsDocument().get()).toEqual({ quietVolume: 30 });
    });

    test('a value saved by a newer build is refused and not written back with an older version', async () => {
      const newer = { dataVersion: 2, data: { quietVolume: 20 } };
      await store.put('music', newer);
      const change = jest.fn((current: { quietVolume: number }) => current);

      await expect(settingsDocument().update(change)).rejects.toThrow(
        'music is invalid: dataVersion 2 is not a whole number from 0 to 1',
      );
      await expect(
        new KvDocument(store, 'music', settingsSchema, () => ({ quietVolume: 0 }), { steps: [] }).get(),
      ).rejects.toThrow('music is invalid: dataVersion 2 is not a whole number from 0 to 0');
      expect(change).not.toHaveBeenCalled();
      expect(await store.get('music')).toMatchObject({ value: newer, version: 1 });
    });

    test('a document with no renames is stored as it is', async () => {
      await document.set(3);
      expect(await store.get('years')).toMatchObject({ value: 3 });
    });
  });
});
