import { useEffect, useRef, type RefObject } from 'react';

import type { SongRow } from '../../../shared/songs';
import { songRowInputId } from './SongListRow';

/**
 * The year buttons go away after a year choice, and the focus with them. When the next `rows` arrive, the focus moves to
 * the same row, else to the row that took its place, else to `emptyListRef`. A focus that is still somewhere stays.
 *
 * @returns Call it before the save, with the song and the index of its row.
 */
export const useFocusAfterYearChoice = (
  rows: readonly SongRow[] | undefined,
  emptyListRef: RefObject<HTMLElement | null>,
): ((song: SongRow, index: number) => void) => {
  const chosenRef = useRef<{ spotifyId: string; index: number }>(null);

  useEffect(() => {
    const chosen = chosenRef.current;
    const row = rows?.find(({ spotifyId }) => spotifyId === chosen?.spotifyId);

    if (!chosen || row?.unsure) {
      return;
    }

    chosenRef.current = null;

    if (document.activeElement !== document.body) {
      return;
    }

    const next = row ?? rows?.[chosen.index] ?? rows?.at(-1);
    const target = next ? document.getElementById(songRowInputId(next.spotifyId)) : emptyListRef.current;
    target?.focus();
  }, [rows, emptyListRef]);

  return ({ spotifyId }, index) => {
    chosenRef.current = { spotifyId, index };
  };
};
