import type { SongRow } from '../../../shared/songs';

/** How many of the matching songs are selected. */
export type SelectedPart = 'none' | 'some' | 'all';

const selectedPartOf = ({
  selectedCount,
  matchingCount,
}: {
  selectedCount: number;
  matchingCount: number;
}): SelectedPart => {
  if (selectedCount === 0) {
    return 'none';
  }

  return selectedCount === matchingCount ? 'all' : 'some';
};

/** The ids of the selected songs. */
export type SelectedSongs = ReadonlySet<string>;

export const NO_SELECTED_SONGS: SelectedSongs = new Set();

type SongSelection = {
  /** The Spotify ids of all songs that match the filters, also of the songs that are not loaded. */
  matchingIds: readonly string[];
  selected: SelectedSongs;
  onChange: (selected: SelectedSongs) => void;
};

/** A selected song that is not in `matchingIds` stays selected, but it is not in `selectedIds`. */
export const selectionOf = ({ matchingIds, selected, onChange }: SongSelection) => {
  const selectedIds = matchingIds.filter((id) => selected.has(id));
  const selectedPart = selectedPartOf({ selectedCount: selectedIds.length, matchingCount: matchingIds.length });

  const toggle = ({ songId }: SongRow): void => {
    const next = new Set(selected);

    if (!next.delete(songId)) {
      next.add(songId);
    }

    onChange(next);
  };

  return {
    selectedIds,
    selectedPart,
    isSelected: (songId: string): boolean => selected.has(songId),
    toggle,
    toggleAll: () => onChange(selectedPart === 'all' ? NO_SELECTED_SONGS : new Set(matchingIds)),
    clear: () => onChange(NO_SELECTED_SONGS),
  };
};
