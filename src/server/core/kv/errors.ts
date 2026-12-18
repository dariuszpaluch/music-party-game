export class KvKeyError extends Error {
  constructor(readonly key: string) {
    super(`Invalid KV key: ${JSON.stringify(key)}`);
    this.name = 'KvKeyError';
  }
}

export class KvValueError extends Error {
  constructor(
    readonly key: string,
    reason: string,
  ) {
    super(`Invalid JSON value for KV key ${JSON.stringify(key)}: ${reason}`);
    this.name = 'KvValueError';
  }
}

export class KvValueTooLargeError extends Error {
  constructor(
    readonly key: string,
    readonly bytes: number,
  ) {
    super(`Value for KV key ${JSON.stringify(key)} is too large: ${bytes} bytes`);
    this.name = 'KvValueTooLargeError';
  }
}
