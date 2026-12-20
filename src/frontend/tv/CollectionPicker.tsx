import type { ReactNode } from 'react';

import type { CollectionCode, CollectionStatus } from '../../shared/collections';
import type { Dictionary } from '../shared/i18n';
import { Button } from '../ui/Button';
import { CollectionTile } from '../ui/CollectionTile';
import { Icon, isIconName } from '../ui/Icon';
import styles from './CollectionPicker.module.css';
import { useTvText } from './tvLang';
import type { useCollections } from './useCollections';

const groupsOf = (t: Dictionary) => [
  {
    id: 'printed',
    title: t.collectionsPrintedTitle,
    label: t.collectionsPrintedGroup,
    source: t.collectionsPrintedSource,
    holds: (collection: CollectionStatus) => collection.printed,
  },
  {
    id: 'other',
    title: t.collectionsOtherTitle,
    label: t.collectionsOtherGroup,
    source: t.collectionsOtherSource,
    holds: (collection: CollectionStatus) => !collection.printed,
  },
];

export const CollectionPicker = ({
  collections,
  onSongs,
}: {
  collections: ReturnType<typeof useCollections>;
  onSongs: () => void;
}): ReactNode => {
  const t = useTvText();
  const { status, failed, saving, pick } = collections;

  if (!status) {
    return failed ? (
      <p className={styles.problem} role="alert">
        {t.collectionsFailed}
      </p>
    ) : null;
  }

  const toggle = (code: CollectionCode, on: boolean): void =>
    void pick(on ? [...status.picked, code] : status.picked.filter((picked) => picked !== code));

  return (
    <div className={styles.collections} data-testid="collections">
      {groupsOf(t).map(({ id, title, label, source, holds }) => {
        const shown = status.collections.filter(
          (collection) => holds(collection) && (collection.available || collection.broken),
        );

        if (shown.length === 0) {
          return null;
        }

        return (
          <section key={id} className={styles.group}>
            <h3 className={styles.groupTitle}>
              {title}
              <span
                className={styles.info}
                title={source}
                role="img"
                aria-label={source}
                data-testid={`collection-info-${id}`}
              >
                <Icon name="info" size={16} />
              </span>
            </h3>
            <div className={styles.grid} role="group" aria-label={label}>
              {shown.map((collection) => {
                const { code, name, icon, color } = collection;
                const on = status.picked.includes(code);

                return (
                  <CollectionTile
                    key={code}
                    name={name}
                    sub={collection.available ? t.collectionSongs(collection.cards) : t.collectionsFileBroken}
                    icon={isIconName(icon) ? icon : 'vinyl'}
                    color={color}
                    on={on}
                    data-testid={`collection-${code}`}
                    disabled={saving || !collection.available}
                    onClick={() => toggle(code, !on)}
                  />
                );
              })}
            </div>
          </section>
        );
      })}
      {status.folderFound ? (
        <div className={styles.summaryRow}>
          <span className={styles.summary} data-testid="collections-summary">
            {t.collectionsPicked(status.picked.length, status.deckSize)}
          </span>
          <Button variant="tonal" iconRight="chevron-right" data-testid="songs-open-lobby" onClick={onSongs}>
            {t.songsLink}
          </Button>
        </div>
      ) : (
        <p className={styles.problem} role="alert" data-testid="collections-problem">
          {t.collectionsFolderMissing}
        </p>
      )}
      {failed && (
        <p className={styles.problem} role="alert">
          {t.collectionsFailed}
        </p>
      )}
    </div>
  );
};
