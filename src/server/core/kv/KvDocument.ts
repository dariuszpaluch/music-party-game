import type { Kv } from './KvStore';
import { readSavedData, SAVED_RENAMES, toSavedData, type DocumentRenames, type KvDocumentKey } from './savedData';

export type KvSchema<T> = { parse(raw: unknown): T };

/**
 * One validated, cached document with reads and writes serialized in call order. It reads old saved data with the
 * renames of `SAVED_RENAMES`.
 */
export class KvDocument<T> {
  private cached: { value: T } | undefined;
  private reading: Promise<T> | undefined;
  private chain: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly store: Kv,
    readonly key: KvDocumentKey,
    private readonly schema: KvSchema<T>,
    private readonly defaults: () => T,
  ) {}

  /** The returned value must not be mutated: use `update` to change it. */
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

  set(next: T): Promise<void> {
    this.reading = undefined;

    return this.enqueue(() => this.write(next));
  }

  /** `change` gets a copy of the current value and returns the next one. */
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

    const renames: DocumentRenames = SAVED_RENAMES[this.key];
    const { formerKey } = renames;
    const entry =
      (await this.store.get<unknown>(this.key)) ?? (formerKey ? await this.store.get<unknown>(formerKey) : null);
    let value: T;

    if (entry === null) {
      value = this.defaults();
    } else {
      try {
        value = this.schema.parse(readSavedData(entry.value, renames));
      } catch (error) {
        throw new Error(`${this.key} is invalid: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    this.cached = { value };

    return value;
  }

  private async write(next: T): Promise<void> {
    await this.store.put(this.key, toSavedData(next, SAVED_RENAMES[this.key]));
    this.cached = { value: next };
  }
}
