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
    if (this.reading) {
      return this.reading;
    }

    const reading = this.enqueue(() => this.load()).finally(() => {
      if (this.reading === reading) {
        this.reading = undefined;
      }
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

  private enqueue<R>(operation: () => Promise<R>): Promise<R> {
    const result = this.chain.then(operation);
    this.chain = result.catch(() => undefined);

    return result;
  }

  private async load(): Promise<T> {
    if (this.cached) {
      return this.cached.value;
    }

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
