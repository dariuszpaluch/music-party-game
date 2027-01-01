import type { ReactNode } from 'react';

import type { CollectionCode } from '../../../shared/collections';
import { CollectionTile } from '../../ui/CollectionTile';
import { isIconName } from '../../ui/Icon';
import { useHostControls } from '../hostControls';
import styles from './CollectionPicker.module.css';
import type { useCollections } from './useCollections';

/** The tiles and the sum of the picked Collections. `children` stand next to the sum. */
export const CollectionPicker = ({
  collections,
  children,
}: {
  collections: ReturnType<typeof useCollections>;
  children?: ReactNode;
}): ReactNode => {
  const { t } = useHostControls();
  const { status, failed, saving, pick } = collections;

  if (!status) {
    return failed ? (
      <p className={styles.problem} role="alert">
        {t.collectionsFailed}
      </p>
    ) : null;
  }

  const shown = status.collections.filter(({ available, broken }) => available || broken);
  const toggle = (code: CollectionCode, on: boolean): void =>
    void pick(on ? [...status.picked, code] : status.picked.filter((picked) => picked !== code));

  return (
    <div className={styles.collections} data-testid="collections">
      {shown.length > 0 && (
        <div className={styles.grid} role="group" aria-label={t.collectionsLabel}>
          {shown.map((collection) => {
            const { code, name, icon, color } = collection;
            const on = status.picked.includes(code);

            return (
              <CollectionTile
                key={code}
                name={name}
                badgeLabel={collection.allYearsConfirmed ? t.collectionYearsConfirmed : undefined}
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
      )}
      {status.folderFound ? (
        <div className={styles.summaryRow}>
          <span className={styles.summary} data-testid="collections-summary">
            {t.collectionsPicked(status.picked.length, status.deckSize)}
          </span>
          {children}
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
