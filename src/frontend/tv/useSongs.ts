import { useCallback, useEffect, useState } from 'react';

import type { SongCollectionFilter, SongRow, SongsPage, SongTab } from '../../shared/songs';
import type { Dictionary } from '../shared/i18n';
import { useTvText } from './tvLang';

/** `null` when the song was saved, `'conflict'` when another edit changed it first, otherwise a text for the failure. */
export type SaveProblem = 'conflict' | string | null;

export type SongEdit = { title: string; artist: string; year: number; confirmed: boolean };

export type SongsQuery = {
  q: string;
  collection: SongCollectionFilter;
  tab: SongTab;
  /** How many of the first rows to load. */
  limit: number;
  /** A new value reads the page again, e.g. when the year check saved a result. */
  refreshKey?: string;
};

const problemText = async (t: Dictionary, res: Response | undefined): Promise<string> => {
  const body = (await res?.json().catch(() => ({}))) as { error?: string } | undefined;
  const code = body?.error ?? '';
  const music: Record<string, string> = t.musicProblems;
  const game: Record<string, string> = t.gameErrors;

  return music[code] ?? game[code] ?? t.gameErrors.failed;
};

export const useSongs = ({ q, collection, tab, limit, refreshKey }: SongsQuery) => {
  const t = useTvText();
  const [data, setData] = useState<SongsPage>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const abort = new AbortController();
    const params = new URLSearchParams({ q, collection, tab, limit: String(limit) });
    fetch(`/api/host/songs?${params}`, { signal: abort.signal })
      .then((res) => (res.ok ? (res.json() as Promise<SongsPage>) : Promise.reject(new Error(String(res.status)))))
      .then((next) => {
        setData(next);
        setLoadFailed(false);
      })
      .catch((error: unknown) => {
        if (!abort.signal.aborted) {
          setLoadFailed(true);
        }

        return error;
      });

    return () => abort.abort();
  }, [q, collection, tab, limit, version, refreshKey]);

  const switchSongs = useCallback(
    async (spotifyIds: string[], switchedOn: boolean): Promise<void> => {
      const res = await fetch('/api/host/songs/switch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ spotifyIds, switchedOn }),
      }).catch(() => undefined);
      setProblem(res?.ok ? null : t.songsSwitchFailed);
      setVersion((current) => current + 1);
    },
    [t],
  );
  const toggle = useCallback(
    ({ spotifyId, switchedOn }: SongRow) => switchSongs([spotifyId], !switchedOn),
    [switchSongs],
  );

  const speaker = useCallback(
    async (route: string): Promise<string | null> => {
      const res = await fetch(`/api/host/songs/${route}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      }).catch(() => undefined);
      const text = res?.ok ? null : await problemText(t, res);
      setProblem(text);

      return text;
    },
    [t],
  );
  const preview = useCallback(({ spotifyId }: SongRow) => speaker(`${spotifyId}/preview`), [speaker]);
  const stopPreview = useCallback(() => speaker('preview/stop'), [speaker]);

  const save = useCallback(
    async ({ spotifyId }: SongRow, edit: SongEdit): Promise<SaveProblem> => {
      const res = await fetch(`/api/host/songs/${spotifyId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(edit),
      }).catch(() => undefined);

      if (
        res?.status === 409 &&
        ((await res.json().catch(() => ({}))) as { error?: string }).error === 'year-conflict'
      ) {
        setVersion((current) => current + 1);

        return 'conflict';
      }

      if (!res?.ok) {
        return t.songEdit.failed;
      }

      setVersion((current) => current + 1);

      return null;
    },
    [t],
  );

  return { data, loadFailed, problem, toggle, switchSongs, preview, stopPreview, save };
};
