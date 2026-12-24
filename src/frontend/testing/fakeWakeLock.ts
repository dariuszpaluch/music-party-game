import { act } from 'react';

type Request = { type: string; answer: () => Promise<void>; refuse: () => Promise<void> };

export type FakeWakeLock = {
  /** Every request so far, oldest first. With `on-demand`, a request waits for its `answer` or `refuse`. */
  requests: Request[];
  /** How many locks keep the screen on now. */
  held: () => number;
  /** As a browser with a low battery: it drops every lock while the page is in view. */
  dropAll: () => void;
};

const setWakeLock = (value: unknown): void => {
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value });
};

/** As a browser on an `http` address: `navigator` has no `wakeLock`. */
export const removeWakeLock = (): void => {
  Reflect.deleteProperty(navigator, 'wakeLock');
};

/** Puts a Screen Wake Lock API into `navigator`. As in a browser, a hidden page loses its locks and gets no new one. */
export const installWakeLock = ({ answers = 'at-once' }: { answers?: 'at-once' | 'on-demand' } = {}): FakeWakeLock => {
  const requests: Request[] = [];
  const locks = new Set<object>();
  const isHidden = (): boolean => document.visibilityState === 'hidden';

  document.addEventListener('visibilitychange', () => {
    if (isHidden()) {
      locks.clear();
    }
  });

  setWakeLock({
    request: (type: string) =>
      new Promise((resolve, reject) => {
        const refuse = (): void => reject(new DOMException('refused', 'NotAllowedError'));

        const answer = (): void => {
          if (isHidden()) {
            refuse();

            return;
          }

          const lock = { release: async () => void locks.delete(lock) };
          locks.add(lock);
          resolve(lock);
        };

        requests.push({
          type,
          answer: () => act(async () => answer()),
          refuse: () => act(async () => refuse()),
        });

        if (answers === 'at-once') {
          answer();
        }
      }),
  });

  return { requests, held: () => locks.size, dropAll: () => locks.clear() };
};
