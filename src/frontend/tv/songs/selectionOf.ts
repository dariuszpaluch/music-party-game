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

/** The Spotify ids of the selected songs. */
export type SelectedSongs = ReadonlySet<string>;

export const NO_SELECTED_SONGS: SelectedSongs = new Set();

type SongSelection = {
  visibleSongs: readonly SongRow[];
  selected: SelectedSongs;
  onChange: (selected: SelectedSongs) => void;
};

/** A selected song that is not in `visibleSongs` stays selected, but it is not in `selectedIds`. */
export const selectionOf = ({ visibleSongs, selected, onChange }: SongSelection) => {
  const visibleIds = visibleSongs.map(({ spotifyId }) => spotifyId);
  const selectedIds = visibleIds.filter((id) => selected.has(id));
  const selectedPart = selectedPartOf({ selectedCount: selectedIds.length, visibleCount: visibleIds.length });

  const toggle = ({ spotifyId }: SongRow): void => {
    const next = new Set(selected);

    if (!next.delete(spotifyId)) {
      next.add(spotifyId);
    }

    onChange(next);
  };

  return {
    selectedIds,
    selectedPart,
    isSelected: (spotifyId: string): boolean => selected.has(spotifyId),
    toggle,
    toggleAll: () => onChange(selectedPart === 'all' ? NO_SELECTED_SONGS : new Set(visibleIds)),
    clear: () => onChange(NO_SELECTED_SONGS),
  };
};
