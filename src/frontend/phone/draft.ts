export type Draft = { title: string; artist: string };

const STORAGE_KEY = 'music-party-draft';
const EMPTY: Draft = { title: '', artist: '' };

/** Reads the draft of a Card (`TurnView.cardKey`). It survives a reload; sessionStorage may be blocked, then the draft is just empty. */
export const loadDraft = (cardKey: string): Draft => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null') as ({ cardKey: string } & Draft) | null;

    return saved?.cardKey === cardKey ? { title: saved.title, artist: saved.artist } : EMPTY;
  } catch {
    return EMPTY;
  }
};

/** Saves the draft of a Card; it keeps one draft only, so the draft of an older Card is gone. */
export const saveDraft = (cardKey: string, draft: Draft): void => {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ cardKey, ...draft }));
  } catch {}
};

export const clearDraft = (): void => {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {}
};
