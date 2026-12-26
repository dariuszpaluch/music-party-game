import { useRef, type ReactNode, type RefObject } from 'react';

import type { SongCollectionFilter, SongRow, SongsPage } from '../../../shared/songs';
import { useTvText } from '../tvLang';
import type { CheckState } from './CheckCell';
import { LoadMore } from './LoadMore';
import { SelectedSongsBar } from './SelectedSongsBar';
import { selectionOf, type SelectedSongs } from './selectionOf';
import { SongEditDialog } from './SongEditDialog';
import { SongListHead } from './SongListHead';
import { SongListRow } from './SongListRow';
import styles from './SongListScreen.module.css';
import { useFocusAfterYearChoice } from './useFocusAfterYearChoice';
import type { SongActions } from './useSongs';

type YearCheck = {
  stateOf: (spotifyId: string) => CheckState;
  start: (spotifyIds: string[]) => void;
  /** Why the last check did not start or stopped. */
  problem?: string;
};

type SongListProps = {
  /** The last loaded page. While a new one loads, it is not yet of `collection`. */
  page: SongsPage;
  /** The selected Collection filter. */
  collection: SongCollectionFilter;
  /** How many rows the screen asks for. */
  limit: number;
  /** Asks for more rows. Keep it stable. */
  onMore: () => void;
  actions: SongActions;
  yearCheck: YearCheck;
  canPreview: boolean;
  selected: SelectedSongs;
  onSelectedChange: (selected: SelectedSongs) => void;
  /** The song in the editor, `null` when the editor is closed. */
  editing: SongRow | null;
  onEditingChange: (song: SongRow | null) => void;
  /** Gets the focus after a year choice that empties the list. */
  emptyListRef: RefObject<HTMLElement | null>;
  /** Shown between the bar of the selected songs and the rows. */
  children: ReactNode;
};

export const SongList = ({
  page,
  collection,
  limit,
  onMore,
  actions,
  yearCheck,
  canPreview,
  selected,
  onSelectedChange,
  editing,
  onEditingChange,
  emptyListRef,
  children,
}: SongListProps): ReactNode => {
  const t = useTvText();
  const listRef = useRef<HTMLElement>(null);
  const { items, matchingIds, edited, total, picked, available } = page;
  const { selectedIds, selectedPart, isSelected, toggle, toggleAll, clear } = selectionOf({
    matchingIds,
    selected,
    onChange: onSelectedChange,
  });
  const rememberYearChoice = useFocusAfterYearChoice(items, emptyListRef);
  const loadedSongs = edited ? [...items, edited] : items;
  const hasMore = items.length === limit && total > limit;
  const collectionCounts: Record<string, number | undefined> = { picked: picked.length, all: available.length };
  const hasCollectionColumn = (collectionCounts[collection] ?? 1) > 1;
  const collectionNameOf = ({ collections: [first] }: SongRow): string | undefined =>
    available.find(({ code }) => code === first)?.name ?? first;

  return (
    <>
      {selectedIds.length > 0 && (
        <SelectedSongsBar
          count={selectedIds.length}
          onSwitchOff={() => void actions.switchSongs(selectedIds, false)}
          onSwitchOn={() => void actions.switchSongs(selectedIds, true)}
          onCheck={() => yearCheck.start(selectedIds)}
          onUnselect={clear}
        />
      )}
      {children}
      <section ref={listRef} aria-label={t.songsTitle} className={styles.list}>
        <SongListHead
          selectedPart={selectedPart}
          hasCollectionColumn={hasCollectionColumn}
          onToggleAll={items.length ? toggleAll : undefined}
        />
        {items.map((song, index) => (
          <SongListRow
            key={song.spotifyId}
            song={song}
            collectionName={hasCollectionColumn ? collectionNameOf(song) : undefined}
            check={yearCheck.stateOf(song.spotifyId)}
            isSelected={isSelected(song.spotifyId)}
            canPreview={canPreview}
            canConfirmYear={actions.canConfirmYear}
            onSelect={toggle}
            onToggle={(row) => void actions.toggle(row)}
            onPreview={(row) => void actions.preview(row)}
            onCheck={({ spotifyId }) => yearCheck.start([spotifyId])}
            onEdit={onEditingChange}
            onConfirmYear={(row, year) => {
              rememberYearChoice(row, index);
              void actions.confirmYear(row, year);
            }}
          />
        ))}
        {!items.length && <p className={styles.empty}>{t.songsEmpty}</p>}
        {hasMore && <LoadMore listRef={listRef} onMore={onMore} />}
      </section>
      {editing && (
        <SongEditDialog
          song={loadedSongs.find(({ spotifyId }) => spotifyId === editing.spotifyId) ?? editing}
          canPreview={canPreview}
          check={yearCheck.stateOf(editing.spotifyId)}
          checkProblem={yearCheck.problem}
          onCheck={({ spotifyId }) => yearCheck.start([spotifyId])}
          onSave={actions.save}
          onPreview={actions.preview}
          onStopPreview={actions.stopPreview}
          onClose={() => onEditingChange(null)}
        />
      )}
    </>
  );
};
