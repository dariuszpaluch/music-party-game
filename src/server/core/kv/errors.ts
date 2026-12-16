/** A key does not match the store's key pattern. */
export class KvKeyError extends Error {
  constructor(readonly key: string) {
    super(`Invalid KV key: ${JSON.stringify(key)}`);
    this.name = 'KvKeyError';
  }
}

/** A value cannot be serialized as JSON. */
export class KvValueError extends Error {
  constructor(
    readonly key: string,
    reason: string,
  ) {
    super(`Invalid JSON value for KV key ${JSON.stringify(key)}: ${reason}`);
    this.name = 'KvValueError';
  }
}

/** A serialized value exceeds the store's UTF-8 byte limit. */
export class KvValueTooLargeError extends Error {
  constructor(
    readonly key: string,
    readonly bytes: number,
  ) {
    super(`Value for KV key ${JSON.stringify(key)} is too large: ${bytes} bytes`);
    this.name = 'KvValueTooLargeError';
  }
}

/** An optimistic write expected a different live version. */
export class KvConflictError extends Error {
  constructor(
    readonly key: string,
    readonly expected: number,
    readonly actual: number,
  ) {
    super(`Version conflict for KV key ${JSON.stringify(key)}: expected ${expected}, actual ${actual}`);
    this.name = 'KvConflictError';
  }
}
