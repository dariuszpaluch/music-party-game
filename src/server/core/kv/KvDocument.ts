import { ZodError } from 'zod';

import { captureError } from '../errorTracking';
import type { Kv } from './KvStore';
import { readSavedData, SAVED_RENAMES, toSavedData, type DocumentRenames, type KvDocumentKey } from './savedData';

export type KvSchema<T> = { parse(raw: unknown): T };

export type KvDocumentOptions<T> = {
  schema: KvSchema<T>;
  defaults: () => T;
  /** Runs after each save. */
  onSave?: () => void;
};

const misfitReason = (error: unknown): string => {
  if (error instanceof ZodError) {
    const issues = error.issues.map(
      ({ path, code }) => `${path.map((key) => (typeof key === 'number' ? '*' : String(key))).join('.')}: ${code}`,
    );

    return [...new Set(issues)].join('; ');
  }

  return error instanceof Error ? error.message : String(error);
};

const reportReset = (key: KvDocumentKey, error: unknown): void => {
  const message = `The saved ${key} does not fit this version of the app and starts empty: ${misfitReason(error)}`;
  console.error(`[kv] ${message}`);
  captureError(new Error(message));
};

/**
 * One validated, cached document with reads and writes serialized in call order. It reads old saved data with the
 * renames of `SAVED_RENAMES`. A stored value that does not fit throws. Only a document with an `oldestVersion` there
 * starts from its defaults instead: the reason is logged and reported with no stored value in it, and the next write
 * replaces the stored value.
 */
export class KvDocument<T> {
  private cached: { value: T } | undefined;
  private reading: Promise<T> | undefined;
  private chain: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly store: Kv,
    readonly key: KvDocumentKey,
    private readonly options: KvDocumentOptions<T>,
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

  /**
   * `change` gets a copy of the current value and returns the next one. Nothing is saved when it throws. A `change` that
   * waits for this document never ends.
   */
  update(change: (current: T) => T | Promise<T>): Promise<T> {
    this.reading = undefined;

    return this.enqueue(async () => {
      const next = await change(structuredClone(await this.load()));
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
      value = this.options.defaults();
    } else {
      try {
        value = this.options.schema.parse(readSavedData(entry.value, renames));
      } catch (error) {
        if (renames.oldestVersion === undefined) {
          throw new Error(`${this.key} is invalid: ${error instanceof Error ? error.message : String(error)}`);
        }

        reportReset(this.key, error);
        value = this.options.defaults();
      }
    }

    this.cached = { value };

    return value;
  }

  private async write(next: T): Promise<void> {
    await this.store.put(this.key, toSavedData(next, SAVED_RENAMES[this.key]));
    this.cached = { value: next };
    this.options.onSave?.();
  }
}
