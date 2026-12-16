import { KvDocument } from './KvDocument';
import { KvStore } from './KvStore';

describe('KvDocument', () => {
  let store: KvStore;
  const schema = {
    parse(raw: unknown): number {
      if (typeof raw !== 'number') throw new Error('expected number');
      return raw;
    },
  };
  let document: KvDocument<number>;

  beforeEach(() => {
    store = new KvStore(':memory:');
    document = new KvDocument(store, 'count', schema, () => 0);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    store.close();
  });

  test('get returns defaults for a missing key and does not write', async () => {
    expect(await document.get()).toBe(0);
    expect(await store.get('count')).toBeNull();
  });

  test('get parses the stored value once and caches it', async () => {
    await store.put('count', 4);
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
    await store.put('count', 'broken');
    await expect(document.get()).rejects.toThrow('count is invalid: expected number');
    await store.put('count', 8);
    expect(await document.get()).toBe(8);
  });

  test('update rejects an invalid stored value and leaves the row and version unchanged', async () => {
    await store.put('count', 'broken');
    const stored = await store.get('count');
    const change = jest.fn((current: number) => current + 1);
    await expect(document.update(change)).rejects.toThrow('count is invalid: expected number');
    expect(change).not.toHaveBeenCalled();
    expect(await store.get('count')).toEqual(stored);
  });

  test('concurrent first gets share a failed read and a later get retries', async () => {
    const read = jest.spyOn(store, 'get').mockRejectedValueOnce(new Error('read failed'));
    const results = await Promise.allSettled([document.get(), document.get()]);
    expect(results.map((result) => result.status)).toEqual(['rejected', 'rejected']);
    expect(read).toHaveBeenCalledTimes(1);
    expect(await document.get()).toBe(0);
    expect(read).toHaveBeenCalledTimes(2);
  });

  test('a get after a queued set observes that set even while a first get is pending', async () => {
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
    expect(await store.get('count')).toMatchObject({ value: 2 });
  });

  test('two updates without await both land in call order', async () => {
    const first = document.update((current) => current + 2);
    const second = document.update((current) => current * 3);
    expect(await Promise.all([first, second])).toEqual([2, 6]);
    expect(await store.get('count')).toMatchObject({ value: 6, version: 2 });
  });

  test('a failed write rejects and keeps the previous value in memory, then the chain recovers', async () => {
    await document.set(5);
    jest.spyOn(store, 'put').mockRejectedValueOnce(new Error('disk full'));
    await expect(document.set(9)).rejects.toThrow('disk full');
    expect(await document.get()).toBe(5);
    expect(await store.get('count')).toMatchObject({ value: 5 });
    expect(await document.update((current) => current + 1)).toBe(6);
    expect(await store.get('count')).toMatchObject({ value: 6 });
  });

  test('an in-place object update with a failed write leaves memory unchanged and no phantom changes', async () => {
    const objectDocument = new KvDocument<{ meals: string[] }>(
      store,
      'meals',
      { parse: (raw) => raw as { meals: string[] } },
      () => ({ meals: [] }),
    );
    await objectDocument.set({ meals: ['breakfast'] });
    jest.spyOn(store, 'put').mockRejectedValueOnce(new Error('disk full'));

    await expect(
      objectDocument.update((current) => {
        current.meals.push('phantom lunch');
        return current;
      }),
    ).rejects.toThrow('disk full');
    expect(await objectDocument.get()).toEqual({ meals: ['breakfast'] });
    expect(await store.get('meals')).toMatchObject({ value: { meals: ['breakfast'] } });

    expect(
      await objectDocument.update((current) => {
        current.meals.push('dinner');
        return current;
      }),
    ).toEqual({ meals: ['breakfast', 'dinner'] });
    expect(await objectDocument.get()).toEqual({ meals: ['breakfast', 'dinner'] });
    expect(await store.get('meals')).toMatchObject({ value: { meals: ['breakfast', 'dinner'] }, version: 2 });
  });

  test('set and update share call order even before the first read', async () => {
    const first = document.set(3);
    const second = document.update((current) => current + 4);
    const third = document.set(10);
    const fourth = document.update((current) => current * 2);
    await Promise.all([first, second, third, fourth]);
    expect(await document.get()).toBe(20);
    expect(await store.get('count')).toMatchObject({ value: 20, version: 4 });
  });

  test('an update with a failed write does not break the next queued update', async () => {
    await document.set(5);
    jest.spyOn(store, 'put').mockRejectedValueOnce(new Error('disk full'));
    const failed = document.update((current) => current + 100);
    const next = document.update((current) => current + 2);
    await expect(failed).rejects.toThrow('disk full');
    expect(await next).toBe(7);
    expect(await store.get('count')).toMatchObject({ value: 7 });
  });

  test('updateWith writes both documents in one step, or neither when the write fails', async () => {
    const other = new KvDocument(store, 'total', schema, () => 0);
    expect(await document.updateWith(other, (count, total) => [count + 1, total + 10])).toEqual([1, 10]);
    jest.spyOn(store, 'putMany').mockRejectedValueOnce(new Error('disk full'));
    await expect(document.updateWith(other, (count, total) => [count + 1, total + 10])).rejects.toThrow('disk full');
    expect([await document.get(), await other.get()]).toEqual([1, 10]);
    expect(await document.updateWith(other, (count, total) => [count + 1, total + 10])).toEqual([2, 20]);
    expect([(await store.get('count'))?.value, (await store.get('total'))?.value]).toEqual([2, 20]);
  });

  test('updateWith waits for queued updates of both documents', async () => {
    const other = new KvDocument(store, 'total', schema, () => 0);
    const first = other.update((total) => total + 5);
    const both = document.updateWith(other, (count, total) => [count + total, total * 2]);
    await first;
    expect(await both).toEqual([5, 10]);
  });

  test('updateWithTwo writes three documents in one step, or none when the write fails', async () => {
    const second = new KvDocument(store, 'total', schema, () => 0);
    const third = new KvDocument(store, 'max', schema, () => 0);
    const step = (count: number, total: number, max: number): [number, number, number] => [
      count + 1,
      total + 10,
      max + 100,
    ];
    expect(await document.updateWithTwo(second, third, step)).toEqual([1, 10, 100]);
    jest.spyOn(store, 'putMany').mockRejectedValueOnce(new Error('disk full'));
    await expect(document.updateWithTwo(second, third, step)).rejects.toThrow('disk full');
    expect([await document.get(), await second.get(), await third.get()]).toEqual([1, 10, 100]);
    const first = third.update((max) => max + 1);
    expect(await document.updateWithTwo(second, third, step)).toEqual([2, 20, 201]);
    await first;
    expect((await store.get('max'))?.value).toBe(201);
    await expect(document.updateWithTwo(second, second, step)).rejects.toThrow('three different');
  });

  test('updateWith refuses documents of two stores', async () => {
    const otherStore = new KvStore(':memory:');
    const other = new KvDocument(otherStore, 'total', schema, () => 0);
    await expect(document.updateWith(other, (count, total) => [count, total])).rejects.toThrow('one store');
    otherStore.close();
  });
});
