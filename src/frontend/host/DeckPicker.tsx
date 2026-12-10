import type { CSSProperties, ReactNode } from 'react';

import { EDITIONS, PRINTED_EDITIONS, type EditionCode } from '../../shared/decks';
import { DICTIONARY } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import type { IconName } from '../shared/lucide';
import styles from './DeckPicker.module.css';
import type { useDecks } from './useDecks';

const t = DICTIONARY.pl;

/** Own cover art of each deck (no product artwork): a colour tile with a genre icon. */
const COVERS: Record<EditionCode, { icon: IconName; color: string }> = {
  aaae0001: { icon: 'disc', color: '#ffd23f' },
  aaae0004: { icon: 'sun', color: '#ffa43a' },
  aaae0002: { icon: 'disc', color: '#e8c9a0' },
  aaae0008: { icon: 'disc-3', color: '#f7a8e0' },
  aaae0010: { icon: 'zap', color: '#ff6b9e' },
  aaae0017: { icon: 'mic', color: '#b992ff' },
  aaae0009: { icon: 'film', color: '#4fc3f7' },
  aaae0012: { icon: 'tree-pine', color: '#3ddbb0' },
  aaae0005: { icon: 'grid-3x3', color: '#b8f15a' },
  aaae0016: { icon: 'sun', color: '#ffa43a' },
  aaae0014: { icon: 'film', color: '#4fc3f7' },
  aaae0015: { icon: 'grid-3x3', color: '#b8f15a' },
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
                  <button
                    key={code}
                    type="button"
                    className={styles.deck}
                    aria-pressed={on}
                    data-testid={`deck-${code}`}
                    // A second tap while a save runs would compute from the old pick
                    disabled={saving || !edition.available}
                    onClick={() => toggle(code, !on)}
                  >
                    <span className={styles.cover} style={{ '--cover': color } as CSSProperties}>
                      <Icon name={icon} size={28} />
                    </span>
                    <span className={styles.text}>
                      <span className={styles.name}>{name.pl}</span>
                      <span className={styles.sub}>
                        {edition.available ? t.deckSongs(edition.cards) : t.decksFileBroken}
                      </span>
                    </span>
                    <span className={styles.check} aria-hidden="true">
                      {on && <Icon name="check" size={14} strokeWidth={3.5} />}
                    </span>
                  </button>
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
          <button type="button" className={styles.songsLink} data-testid="songs-open-lobby" onClick={onSongs}>
            {t.songsLink}
            <Icon name="chevron-right" size={16} />
          </button>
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
