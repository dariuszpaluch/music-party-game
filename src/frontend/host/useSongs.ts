import { useCallback, useEffect, useState } from "react";

import type {
  SongDeckFilter,
  SongRow,
  SongsPage,
  SongTab,
} from "../../shared/songs";
import { DICTIONARY } from "../shared/i18n";

const t = DICTIONARY.pl;

export type SongEdit = {
  title: string;
  artist: string;
  year: number;
  confirmed: boolean;
};

export type SongsQuery = {
  q: string;
  deck: SongDeckFilter;
  tab: SongTab;
  page: number;
  /** A new value reads the page again, e.g. when the year check saved a result. */
  refreshKey?: string;
};

const problemText = async (res: Response | undefined): Promise<string> => {
  const body = (await res?.json().catch(() => ({}))) as
    { error?: string } | undefined;
  const code = body?.error ?? "";
  const music: Record<string, string> = t.musicProblems;
  const game: Record<string, string> = t.gameErrors;
  return music[code] ?? game[code] ?? t.gameErrors.failed;
};

/** A change is saved on the server first, then the page is read again, so the tabs and the counts stay true. */
export const useSongs = ({ q, deck, tab, page, refreshKey }: SongsQuery) => {
  const [data, setData] = useState<SongsPage>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const abort = new AbortController();
    const params = new URLSearchParams({ q, deck, tab, page: String(page) });
    fetch(`/api/host/songs?${params}`, { signal: abort.signal })
      .then((res) =>
        res.ok
          ? (res.json() as Promise<SongsPage>)
          : Promise.reject(new Error(String(res.status))),
      )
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

  const toggle = useCallback(
    async ({ trackId, enabled }: SongRow): Promise<void> => {
      const res = await fetch(`/api/host/songs/${trackId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !enabled }),
      }).catch(() => undefined);
      setProblem(res?.ok ? null : t.songsSwitchFailed);
      setVersion((current) => current + 1);
    },
    [],
  );

  const speaker = useCallback(async (route: string): Promise<string | null> => {
    const res = await fetch(`/api/host/songs/${route}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
    }).catch(() => undefined);
    const text = res?.ok ? null : await problemText(res);
    setProblem(text);
    return text;
  }, []);
  const preview = useCallback(
    ({ trackId }: SongRow) => speaker(`${trackId}/preview`),
    [speaker],
  );
  const stopPreview = useCallback(() => speaker("preview/stop"), [speaker]);

  /** Returns the problem: `conflict` for a 409 year conflict, a text for any other failure, null when saved. */
  const save = useCallback(
    async (
      { trackId }: SongRow,
      edit: SongEdit,
    ): Promise<"conflict" | string | null> => {
      const res = await fetch(`/api/host/songs/${trackId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(edit),
      }).catch(() => undefined);
      if (
        res?.status === 409 &&
        ((await res.json().catch(() => ({}))) as { error?: string }).error ===
          "year-conflict"
      ) {
        // The row may be stale: read the page again for the MusicBrainz year
        setVersion((current) => current + 1);
        return "conflict";
      }
      if (!res?.ok) return t.songEdit.failed;
      setVersion((current) => current + 1);
      return null;
    },
    [],
  );

  return { data, loadFailed, problem, toggle, preview, stopPreview, save };
};
