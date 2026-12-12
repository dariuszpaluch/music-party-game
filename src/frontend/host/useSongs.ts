import { useCallback, useEffect, useState } from 'react';

import type { SongDeckFilter, SongRow, SongsPage, SongTab } from '../../shared/songs';
import { DICTIONARY } from '../shared/i18n';

const t = DICTIONARY.pl;

export type SongsQuery = {
  q: string;
  deck: SongDeckFilter;
  tab: SongTab;
  page: number;
  /** A new value reads the page again, e.g. when the year check saved a result. */
  refreshKey?: string;
};

/**
 * The text for a refused or failed request: a speaker problem, a game refusal or a general failure.
 * @param res - The answer, or undefined when the request itself failed.
 */
const problemText = async (res: Response | undefined): Promise<string> => {
  const body = (await res?.json().catch(() => ({}))) as { error?: string } | undefined;
  const code = body?.error ?? '';
  const music: Record<string, string> = t.musicProblems;
  const game: Record<string, string> = t.gameErrors;
  return music[code] ?? game[code] ?? t.gameErrors.failed;
};

/**
 * One page of the song list, and the switch and the preview of its rows. A change is saved on the server first, then
 * the page is read again, so the tabs and the counts stay true.
 * @param query - Search, deck filter, tab, page and the refresh key.
 * @returns the page (undefined while it loads), what failed, and `toggle` and `preview`.
 */
export const useSongs = ({ q, deck, tab, page, refreshKey }: SongsQuery) => {
  const [data, setData] = useState<SongsPage>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const abort = new AbortController();
    const params = new URLSearchParams({ q, deck, tab, page: String(page) });
    fetch(`/api/host/songs?${params}`, { signal: abort.signal })
      .then((res) => (res.ok ? (res.json() as Promise<SongsPage>) : Promise.reject(new Error(String(res.status)))))
      .then((next) => {
        setData(next);
        setLoadFailed(false);
      })
      .catch((error: unknown) => {
        if (!abort.signal.aborted) setLoadFailed(true);
        return error;
      });
    return () => abort.abort();
  }, [q, deck, tab, page, version, refreshKey]);

  /** Switches one song on or off. */
  const toggle = useCallback(async ({ trackId, enabled }: SongRow): Promise<void> => {
    const res = await fetch(`/api/host/songs/${trackId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: !enabled }),
    }).catch(() => undefined);
    setProblem(res?.ok ? null : t.songsSwitchFailed);
    setVersion((current) => current + 1);
  }, []);

  /** Plays the song on the speaker. */
  const preview = useCallback(async ({ trackId }: SongRow): Promise<void> => {
    const res = await fetch(`/api/host/songs/${trackId}/preview`, {
      method: 'POST',
    }).catch(() => undefined);
    setProblem(res?.ok ? null : await problemText(res));
  }, []);

  return { data, loadFailed, problem, toggle, preview };
};
