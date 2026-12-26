import type { ReactNode, Ref } from 'react';

import { SONG_TABS, type SongCollectionFilter, type SongsPage, type SongTab } from '../../../shared/songs';
import { Button } from '../../ui/Button';
import { InfoHint } from '../../ui/InfoHint';
import { Input } from '../../ui/Input';
import { Segmented } from '../../ui/Segmented';
import { Select } from '../../ui/Select';
import { useTvText } from '../tvLang';
import styles from './SongFilters.module.css';

export type SongFilter = { search: string; collection: SongCollectionFilter; tab: SongTab };

type SongFiltersProps = {
  /** The field of the Collection filter. */
  ref: Ref<HTMLSelectElement>;
  filter: SongFilter;
  /** The last loaded page, undefined before the first one. */
  page?: SongsPage;
  onChange: (filter: SongFilter) => void;
  /** Starts the Year check of the Collection filter. Leave it out while `page` is of another Collection filter. */
  onCheck?: () => void;
};

const NOT_LOADED: Pick<SongsPage, 'picked' | 'available' | 'toCheck'> & Partial<Pick<SongsPage, 'tabCounts'>> = {
  picked: [],
  available: [],
  toCheck: 0,
};

export const SongFilters = ({ ref, filter, page, onChange, onCheck }: SongFiltersProps): ReactNode => {
  const t = useTvText();
  const { picked, available, toCheck, tabCounts } = page ?? NOT_LOADED;
  const collectionOptions = [
    { value: 'picked', name: t.songsCollectionPicked(picked.length) },
    ...available.map(({ code, name }) => ({ value: code, name })),
    { value: 'all', name: t.songsCollectionAll },
  ];
  const collectionName = collectionOptions.find(({ value }) => value === filter.collection)?.name ?? filter.collection;

  return (
    <div className={styles.filters}>
      <Input
        className={styles.search}
        type="search"
        icon="search"
        aria-label={t.songsSearchLabel}
        placeholder={t.songsSearchPlaceholder}
        value={filter.search}
        data-testid="songs-search"
        onChange={(event) => onChange({ ...filter, search: event.target.value })}
      />
      <label htmlFor="collection-filter" className={styles.collectionLabel}>
        {t.songsCollectionLabel}
      </label>
      <Select
        ref={ref}
        id="collection-filter"
        value={filter.collection}
        data-testid="songs-collection"
        onChange={(event) => onChange({ ...filter, collection: event.target.value as SongCollectionFilter })}
      >
        {collectionOptions.map(({ value, name }) => (
          <option key={value} value={value}>
            {name}
          </option>
        ))}
      </Select>
      <InfoHint label={t.yearsHintLabel}>{t.yearsHint}</InfoHint>
      {toCheck > 0 && onCheck && (
        <Button
          icon="calendar-search"
          aria-label={t.songsCheckCollectionAria(toCheck, collectionName)}
          data-testid="songs-check-collection"
          onClick={onCheck}
        >
          {t.songsCheckCollection(toCheck)}
        </Button>
      )}
      <Segmented
        aria-label={t.songsShow}
        tone="accent"
        size="lg"
        options={SONG_TABS.map((value) => ({
          value,
          label: (
            <>
              {t.songsTabs[value]}
              {tabCounts && value !== 'unsure' && <span className={styles.count}>{tabCounts[value]}</span>}
            </>
          ),
          badge: value === 'unsure' ? tabCounts?.unsure : undefined,
        }))}
        value={filter.tab}
        onChange={(tab) => onChange({ ...filter, tab })}
      />
    </div>
  );
};
