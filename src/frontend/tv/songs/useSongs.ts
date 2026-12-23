import { useCallback, useEffect, useRef, useState } from 'react';

import type { SongCollectionFilter, SongRow, SongsPage, SongTab } from '../../../shared/songs';
import type { Dictionary } from '../../shared/i18n';
import { errorOf } from '../../shared/postAction';
import { readJson } from '../../shared/readJson';
import { useTvText } from '../tvLang';

/** `null` when the song was saved, otherwise a text for the failure. */
export type SaveProblem = string | null;

export type SongEdit = { title: string; artist: string; year: number };

export type SongsQuery = {
  q: string;
  collection: SongCollectionFilter;
  tab: SongTab;
  /** How many of the first rows to load. */
  limit: number;
  /** The Spotify id of the song in the editor: `data.edited` keeps it when it leaves the rows. */
  edited?: string;
  /** A new value reads the page again, e.g. when the year check saved a result. */
  refreshKey?: string;
};

const DOUBLE_CLICK_GUARD_MS = 500;

const yearButtonLayoutOf = ({ items }: SongsPage): string =>
  items.map(({ spotifyId, unsure }) => `${spotifyId}:${unsure}`).join('|');

const problemText = async (
  t: Dictionary,
  res: Response | undefined,
  fallback = t.gameErrors.failed,
): Promise<string> => {
  const code = String((res && (await errorOf(res))) ?? '');
  const music: Record<string, string> = t.musicProblems;
  const game: Record<string, string> = t.gameErrors;
  const year: Record<string, string> = t.songsYearProblems;

  return year[code] ?? music[code] ?? game[code] ?? fallback;
};

export const useSongs = ({ q, collection, tab, limit, edited, refreshKey }: SongsQuery) => {
  const t = useTvText();
  const [data, setData] = useState<SongsPage>();
  const [loadedCollection, setLoadedCollection] = useState<SongCollectionFilter>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [isSavingYear, setIsSavingYear] = useState(false);
  const [rowsMovedAt, setRowsMovedAt] = useState<number>();
  const layoutRef = useRef<string>(undefined);

  useEffect(() => {
    const abort = new AbortController();
    const params = new URLSearchParams({ q, collection, tab, limit: String(limit), ...(edited && { edited }) });
    fetch(`/api/host/songs?${params}`, { signal: abort.signal })
      .then(readJson<SongsPage>)
      .then((next) => {
        const layout = yearButtonLayoutOf(next);

        if (layoutRef.current !== undefined && layoutRef.current !== layout) {
          setRowsMovedAt(Date.now());
        }

        layoutRef.current = layout;
        setData(next);
        setLoadedCollection(collection);
        setLoadFailed(false);
      })
      .catch((error: unknown) => {
        if (!abort.signal.aborted) {
          setLoadFailed(true);
        }

        return error;
      });

    return () => abort.abort();
  }, [q, collection, tab, limit, edited, version, refreshKey]);

  useEffect(() => {
    if (rowsMovedAt === undefined) {
      return undefined;
    }

    const timeout = setTimeout(() => setRowsMovedAt(undefined), DOUBLE_CLICK_GUARD_MS);

    return () => clearTimeout(timeout);
  }, [rowsMovedAt]);

  const reload = useCallback(() => setVersion((current) => current + 1), []);

  const switchSongs = useCallback(
    async (spotifyIds: string[], switchedOn: boolean): Promise<void> => {
      const res = await fetch('/api/host/songs/switch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ spotifyIds, switchedOn }),
      }).catch(() => undefined);
      setProblem(res?.ok ? null : t.songsSwitchFailed);
      reload();
    },
    [t, reload],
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

  const send = useCallback(
    async (route: string, body: object): Promise<SaveProblem> => {
      const res = await fetch(`/api/host/songs/${route}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }).catch(() => undefined);
      reload();

      return res?.ok ? null : problemText(t, res, t.songEdit.failed);
    },
    [t, reload],
  );
  const save = useCallback(
    ({ spotifyId, collections: [collection] }: SongRow, edit: SongEdit) => send(spotifyId, { ...edit, collection }),
    [send],
  );
  const confirmYear = useCallback(
    async ({ spotifyId }: SongRow, year: number): Promise<void> => {
      setIsSavingYear(true);
      const text = await send(`${spotifyId}/year`, { year });
      setIsSavingYear(false);
      setProblem(text);
    },
    [send],
  );

  return {
    data,
    /** The Collection filter of `data`: not yet the selected one while a new page loads. */
    loadedCollection,
    loadFailed,
    problem,
    reload,
    toggle,
    switchSongs,
    preview,
    stopPreview,
    save,
    confirmYear,
    /** False during a save and just after the rows moved: a click could then choose the year of a wrong song. */
    canConfirmYear: !isSavingYear && rowsMovedAt === undefined,
  };
};

/** What the host can do with the loaded songs. */
export type SongActions = Omit<
  ReturnType<typeof useSongs>,
  'data' | 'loadedCollection' | 'loadFailed' | 'problem' | 'reload'
>;
