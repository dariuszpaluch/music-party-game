// The caps in one place. They are global, not per IP: behind a proxy every phone shares one address.

/**
 * Open SSE streams (the host screens plus the phones). A party has up to ~12 phones, a few host screens and a
 * reconnecting phone holds two streams for a moment, so ~30 is the busiest real use.
 */
export const MAX_OPEN_STREAMS = 50;
/** Join attempts per minute, failed ones too. 12 phones join in a minute with a few retries after a typo. */
export const MAX_JOINS_PER_MINUTE = 30;
/** Wrong or right host key tries per minute: enough for a typo, too few to guess a key. */
export const MAX_HOST_KEY_TRIES_PER_MINUTE = 10;
export const MINUTE_MS = 60_000;
