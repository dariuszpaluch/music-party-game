// The seat of this phone: the server's player id and secret token, kept in localStorage so a reload or a lost
// Wi-Fi gets the same player back.
import type { Seat } from '../../shared/game';

const SEAT_KEY = 'music-party-seat';

/** Storage can be blocked (private mode): then the phone has no seat. */
export const readSeat = (): Seat | undefined => {
  try {
    const seat: unknown = JSON.parse(localStorage.getItem(SEAT_KEY) ?? 'null');

    if (typeof seat !== 'object' || seat === null) {
      return undefined;
    }

    const { playerId, token } = seat as Partial<Seat>;

    return typeof playerId === 'string' && typeof token === 'string' ? { playerId, token } : undefined;
  } catch {
    return undefined;
  }
};

export const saveSeat = (seat: Seat | undefined): void => {
  try {
    if (seat) {
      localStorage.setItem(SEAT_KEY, JSON.stringify(seat));
    } else {
      localStorage.removeItem(SEAT_KEY);
    }
  } catch {
    // Without storage the seat lasts until the page reloads
  }
};
