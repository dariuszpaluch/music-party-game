/** What a player has typed before the lock-in. The picked gap lives on the server (the title step). */
export type Draft = { title: string; artist: string };

const STORAGE_KEY = 'music-party-draft';
const EMPTY: Draft = { title: '', artist: '' };

/** Reads the draft of a turn. It survives a reload; sessionStorage may be blocked, then the draft is just empty. */
export const loadDraft = (turnKey: string): Draft => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null') as ({ turnKey: string } & Draft) | null;

    return saved?.turnKey === turnKey ? { title: saved.title, artist: saved.artist } : EMPTY;
  } catch {
    return EMPTY;
  }
};

/** Saves the draft of a turn; one slot only, so the draft of an older turn is gone. */
export const saveDraft = (turnKey: string, draft: Draft): void => {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ turnKey, ...draft }));
  } catch {
    // Storage is a convenience only
  }
};

export const clearDraft = (): void => {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage is a convenience only
  }
};
