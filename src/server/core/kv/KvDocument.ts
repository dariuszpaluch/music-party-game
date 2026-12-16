import type { Kv } from './KvStore';

/** Minimal schema interface accepted by a document, including Zod schemas. */
export type KvSchema<T> = { parse(raw: unknown): T };

/** One validated, cached document with reads and writes serialized in call order. */
export class KvDocument<T> {
  private cached: { value: T } | undefined;
  private reading: Promise<T> | undefined;
  private chain: Promise<unknown> = Promise.resolve();

  /** Binds a key to its read schema and defaults for a missing value. */
  constructor(
    private readonly store: Kv,
    readonly key: string,
    private readonly schema: KvSchema<T>,
    private readonly defaults: () => T,
  ) {}

  /**
   * Reads and parses once; concurrent first readers share the cached result.
   * The returned value must not be mutated; use update() to change it.
   */
  get(): Promise<T> {
    if (this.reading) return this.reading;
    const reading = this.enqueue(() => this.load()).finally(() => {
      if (this.reading === reading) this.reading = undefined;
    });
    this.reading = reading;
    return reading;
  }

  /** Writes after earlier operations, updating memory only after success. */
  set(next: T): Promise<void> {
    this.reading = undefined;
    return this.enqueue(() => this.write(next));
  }

  /** Reads, changes and writes within one operation, preserving update call order. */
  update(change: (current: T) => T): Promise<T> {
    this.reading = undefined;
    return this.enqueue(async () => {
      const next = change(structuredClone(await this.load()));
      await this.write(next);
      return next;
    });
  }

  /**
   * Changes this document and `other` and writes both in one store transaction: both writes or none.
   * Waits for this queue, then for the other one, so always pair two documents in the same order.
   */
  updateWith<U>(other: KvDocument<U>, change: (current: T, otherCurrent: U) => [T, U]): Promise<[T, U]> {
    if (other.store !== this.store) return Promise.reject(new Error('updateWith needs documents of one store'));
    this.reading = undefined;
    other.reading = undefined;
    return this.enqueue(() =>
      other.enqueue(async () => {
        const [next, otherNext] = change(structuredClone(await this.load()), structuredClone(await other.load()));
        await this.store.putMany([
          { key: this.key, value: next },
          { key: other.key, value: otherNext },
        ]);
        this.cached = { value: next };
        other.cached = { value: otherNext };
        return [next, otherNext];
      }),
    );
  }

  /**
   * Changes this document and two others and writes all three in one store transaction: all writes or none.
   * Waits for this queue, then for `second`, then for `third`, so always lock documents in the same order.
   */
  updateWithTwo<U, V>(
    second: KvDocument<U>,
    third: KvDocument<V>,
    change: (current: T, secondCurrent: U, thirdCurrent: V) => [T, U, V],
  ): Promise<[T, U, V]> {
    if (second.store !== this.store || third.store !== this.store)
      return Promise.reject(new Error('updateWithTwo needs documents of one store'));
    if (new Set<string>([this.key, second.key, third.key]).size < 3)
      return Promise.reject(new Error('updateWithTwo needs three different documents'));
    this.reading = undefined;
    second.reading = undefined;
    third.reading = undefined;
    return this.enqueue(() =>
      second.enqueue(() =>
        third.enqueue(async () => {
          const [next, secondNext, thirdNext] = change(
            structuredClone(await this.load()),
            structuredClone(await second.load()),
            structuredClone(await third.load()),
          );
          await this.store.putMany([
            { key: this.key, value: next },
            { key: second.key, value: secondNext },
            { key: third.key, value: thirdNext },
          ]);
          this.cached = { value: next };
          second.cached = { value: secondNext };
          third.cached = { value: thirdNext };
          return [next, secondNext, thirdNext];
        }),
      ),
    );
  }

  private enqueue<R>(operation: () => Promise<R>): Promise<R> {
    const result = this.chain.then(operation);
    this.chain = result.catch(() => undefined);
    return result;
  }

  private async load(): Promise<T> {
    if (this.cached) return this.cached.value;
    const entry = await this.store.get<unknown>(this.key);
    let value: T;
    if (entry === null) {
      value = this.defaults();
    } else {
      try {
        value = this.schema.parse(entry.value);
      } catch (error) {
        throw new Error(`${this.key} is invalid: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    this.cached = { value };
    return value;
  }

  private async write(next: T): Promise<void> {
    await this.store.put(this.key, next);
    this.cached = { value: next };
  }
}
