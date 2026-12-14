import type { ReactNode } from 'react';

import type { EditionCode, EditionStatus } from '../../shared/decks';
import { DICTIONARY } from '../shared/i18n';
import { Button } from '../ui/Button';
import { DeckTile } from '../ui/DeckTile';
import { Icon, isIconName } from '../ui/Icon';
import styles from './DeckPicker.module.css';
import type { useDecks } from './useDecks';

const t = DICTIONARY.pl;

/** Two groups by where the year comes from. The name, colour and icon of a tile come from the deck's `.json`. */
const GROUPS = [
  {
    id: 'printed',
    title: t.decksPrintedTitle,
    label: t.decksPrintedGroup,
    source: t.decksPrintedSource,
    holds: (edition: EditionStatus) => edition.printed,
  },
  {
    id: 'other',
    title: t.decksOtherTitle,
    label: t.decksOtherGroup,
    source: t.decksOtherSource,
    holds: (edition: EditionStatus) => !edition.printed,
  },
];

/**
 * The deck tiles of the lobby (docs/mockups/Host-Lobby.dc.html): one tile per edition that has a file, in two groups
 * by where the year comes from, each with its song count (the songs that are on). A tap picks or drops the deck; with
 * none picked the game cannot start. Under the tiles: how many decks and songs the game has, and where the song list is.
 * @param props - The deck data from `useDecks` and what opens the song list.
 * @returns the groups and the summary.
 */
export const DeckPicker = ({
  decks,
  onSongs,
}: {
  decks: ReturnType<typeof useDecks>;
  onSongs: () => void;
}): ReactNode => {
  const { status, failed, saving, pick } = decks;
  if (!status)
    return failed ? (
      <p className={styles.problem} role="alert">
        {t.decksFailed}
      </p>
    ) : null;
  const toggle = (code: EditionCode, on: boolean): void =>
    void pick(on ? [...status.picked, code] : status.picked.filter((picked) => picked !== code));
  return (
    <div className={styles.decks} data-testid="decks">
      {GROUPS.map(({ id, title, label, source, holds }) => {
        // An empty file is not shown; a damaged one is, so the host knows to fix it
        const shown = status.editions.filter((edition) => holds(edition) && (edition.available || edition.broken));
        if (shown.length === 0) return null;
        return (
          <section key={id} className={styles.group}>
            <h3 className={styles.groupTitle}>
              {title}
              <span
                className={styles.info}
                title={source}
                role="img"
                aria-label={source}
                data-testid={`deck-info-${id}`}
              >
                <Icon name="info" size={16} />
              </span>
            </h3>
            <div className={styles.grid} role="group" aria-label={label}>
              {shown.map((edition) => {
                const { code, name, icon, color } = edition;
                const on = status.picked.includes(code);
                return (
                  <DeckTile
                    key={code}
                    name={name}
                    sub={edition.available ? t.deckSongs(edition.cards) : t.decksFileBroken}
                    icon={isIconName(icon) ? icon : 'vinyl'}
                    color={color}
                    on={on}
                    data-testid={`deck-${code}`}
                    // A second tap while a save runs would compute from the old pick
                    disabled={saving || !edition.available}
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
          <span className={styles.summary} data-testid="decks-summary">
            {t.decksPicked(status.picked.length, status.deckSize)}
          </span>
          <Button variant="tonal" iconRight="chevron-right" data-testid="songs-open-lobby" onClick={onSongs}>
            {t.songsLink}
          </Button>
        </div>
      ) : (
        <p className={styles.problem} role="alert" data-testid="decks-problem">
          {t.decksFolderMissing}
        </p>
      )}
      {failed && (
        <p className={styles.problem} role="alert">
          {t.decksFailed}
        </p>
      )}
    </div>
  );
};
