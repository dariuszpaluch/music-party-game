import { useState } from 'react';

import type { SongRow } from '../../../shared/songs';

/** How many of the visible songs are selected. */
export type SelectedPart = 'none' | 'some' | 'all';

const selectedPartOf = ({
  selectedCount,
  visibleCount,
}: {
  selectedCount: number;
  visibleCount: number;
}): SelectedPart => {
  if (selectedCount === 0) {
    return 'none';
  }

  return selectedCount === visibleCount ? 'all' : 'some';
};

/** A selected song that is not in `visibleSongs` stays selected, but it is not in `selectedIds`. */
export const useSelectedSongs = (visibleSongs: readonly SongRow[]) => {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const visibleIds = visibleSongs.map(({ spotifyId }) => spotifyId);
  const selectedIds = visibleIds.filter((id) => selected.has(id));
  const selectedPart = selectedPartOf({ selectedCount: selectedIds.length, visibleCount: visibleIds.length });

  const toggle = ({ spotifyId }: SongRow): void => {
    const next = new Set(selected);

    if (!next.delete(spotifyId)) {
      next.add(spotifyId);
    }

    setSelected(next);
  };

  return {
    selectedIds,
    selectedPart,
    isSelected: (spotifyId: string): boolean => selected.has(spotifyId),
    toggle,
    toggleAll: () => setSelected(new Set(selectedPart === 'all' ? [] : visibleIds)),
    clear: () => setSelected(new Set()),
  };
};
