import type { ReactNode } from 'react';

import { EDITIONS, PRINTED_EDITIONS, type EditionCode } from '../../shared/decks';
import { DICTIONARY } from '../shared/i18n';
import { yearColor } from '../shared/timeline';
import { Button } from '../ui/Button';
import { DeckTile } from '../ui/DeckTile';
import { Icon, type IconName } from '../ui/Icon';
import styles from './DeckPicker.module.css';
import type { useDecks } from './useDecks';

const t = DICTIONARY.pl;

/** The tile colours of the design: the year colours (a deck is a colour like a card is). */
const COLOR = {
  yellow: yearColor(0),
  blue: yearColor(1),
  pink: yearColor(2),
  green: yearColor(3),
  purple: yearColor(4),
  orange: yearColor(5),
  teal: yearColor(6),
  lilac: yearColor(7),
  sand: yearColor(8),
} as const;

/** Own cover art of each deck (no product artwork): a colour tile with a genre icon. */
const COVERS: Record<EditionCode, { icon: IconName; color: string }> = {
  aaae0001: { icon: 'vinyl', color: COLOR.yellow },
  aaae0004: { icon: 'sun', color: COLOR.orange },
  aaae0002: { icon: 'vinyl', color: COLOR.sand },
  aaae0008: { icon: 'disco-ball', color: COLOR.lilac },
  aaae0010: { icon: 'zap', color: COLOR.pink },
  aaae0017: { icon: 'mic', color: COLOR.purple },
  aaae0009: { icon: 'film', color: COLOR.blue },
  aaae0012: { icon: 'tree-pine', color: COLOR.teal },
  aaae0005: { icon: 'grid-3x3', color: COLOR.green },
  aaae0016: { icon: 'sun', color: COLOR.orange },
  aaae0014: { icon: 'film', color: COLOR.blue },
  aaae0015: { icon: 'grid-3x3', color: COLOR.green },
};

const isPrinted = (code: EditionCode): boolean => (PRINTED_EDITIONS as readonly string[]).includes(code);
const GROUPS = [
  {
    id: 'printed',
    title: t.decksPrintedTitle,
    label: t.decksPrintedGroup,
    source: t.decksPrintedSource,
    editions: EDITIONS.filter(({ code }) => isPrinted(code)),
  },
  {
    id: 'other',
    title: t.decksOtherTitle,
    label: t.decksOtherGroup,
    source: t.decksOtherSource,
    editions: EDITIONS.filter(({ code }) => !isPrinted(code)),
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
      {GROUPS.map(({ id, title, label, source, editions }) => {
        // An edition without a file is not shown; a damaged file is, so the host knows to fix it
        const shown = editions.flatMap(({ code, name }) => {
          const edition = status.editions.find((e) => e.code === code);
          return edition && (edition.available || edition.broken) ? [{ code, name, edition }] : [];
        });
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
              {shown.map(({ code, name, edition }) => {
                const on = status.picked.includes(code);
                const { icon, color } = COVERS[code];
                return (
                  <DeckTile
                    key={code}
                    name={name.pl}
                    sub={edition.available ? t.deckSongs(edition.cards) : t.decksFileBroken}
                    icon={icon}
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
