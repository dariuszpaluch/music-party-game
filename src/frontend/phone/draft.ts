/** What a player has typed and picked before the lock-in. */
export type Draft = { gap: number | null; title: string; artist: string };

const STORAGE_KEY = 'music-party-draft';
const EMPTY: Draft = { gap: null, title: '', artist: '' };

/**
 * Reads the draft of a turn. It survives a reload; sessionStorage may be blocked, then the draft is just empty.
 * @param turnKey - Round and active player. Never the card: the phone must not know it.
 * @returns the saved draft, or an empty one when it belongs to another turn.
 */
export const loadDraft = (turnKey: string): Draft => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null') as ({ turnKey: string } & Draft) | null;
    return saved?.turnKey === turnKey ? { gap: saved.gap, title: saved.title, artist: saved.artist } : EMPTY;
  } catch {
    return EMPTY;
  }
};

/**
 * Saves the draft of a turn; one slot only, so the draft of an older turn is gone.
 * @param turnKey - Round and active player.
 * @param draft - Gap, title and artist so far.
 */
export const saveDraft = (turnKey: string, draft: Draft): void => {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ turnKey, ...draft }));
  } catch {
    // Storage is a convenience only
  }
};

/** Forgets the draft (after the lock-in). */
export const clearDraft = (): void => {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage is a convenience only
  }
};
