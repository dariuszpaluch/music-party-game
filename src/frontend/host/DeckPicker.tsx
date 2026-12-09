import type { ReactNode } from 'react';

import { EDITIONS, PRINTED_EDITIONS, type EditionCode } from '../../shared/decks';
import { DICTIONARY } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import styles from './SettingsPanel.module.css';
import type { useDecks } from './useDecks';

const t = DICTIONARY.pl;

const isPrinted = (code: EditionCode): boolean => (PRINTED_EDITIONS as readonly string[]).includes(code);
const SECTIONS = [
  {
    title: t.decksPrintedTitle,
    source: t.decksPrintedSource,
    editions: EDITIONS.filter(({ code }) => isPrinted(code)),
  },
  { title: t.decksOtherTitle, source: t.decksOtherSource, editions: EDITIONS.filter(({ code }) => !isPrinted(code)) },
];

/**
 * The deck part of the settings: a checkbox for each edition that has a file, with its card count, and the size of
 * the deck they make. With none picked the game cannot start. Editions with the printed card year come first, in their own section;
 * the info icon of each edition tells where its data comes from.
 * @returns the fieldset.
 */
export const DeckPicker = ({ decks }: { decks: ReturnType<typeof useDecks> }): ReactNode => {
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
    <fieldset className={styles.decks} data-testid="decks">
      <legend className={styles.legend} data-testid="decks-legend">
        {/* No count when nothing can be picked: "0 picked" would look like a choice the host made */}
        {status.editions.some((edition) => edition.available) ? t.decksLegend(status.picked.length) : t.decksTitle}
      </legend>
      {SECTIONS.map(({ title, source, editions }) => {
        // An edition without a file is not shown; a damaged file is, so the host knows to fix it
        const shown = editions.flatMap(({ code, name }) => {
          const edition = status.editions.find((e) => e.code === code);
          return edition && (edition.available || edition.broken) ? [{ code, name, edition }] : [];
        });
        if (shown.length === 0) return null;
        return (
          <section key={title} className={styles.deckSection}>
            <h3 className={styles.deckSectionTitle}>{title}</h3>
            <div className={styles.deckGrid}>
              {shown.map(({ code, name, edition }) => {
                const checked = status.picked.includes(code);
                return (
                  <div key={code} className={styles.deckRow}>
                    <label className={styles.deck} data-testid={`deck-${code}`}>
                      <input
                        type="checkbox"
                        checked={checked}
                        // A second tap while a save runs would compute from the old pick
                        disabled={saving || !edition.available}
                        onChange={(event) => toggle(code, event.target.checked)}
                      />
                      <span>
                        {name.pl}
                        <span className={styles.count}>{edition.available ? edition.cards : t.decksFileBroken}</span>
                      </span>
                    </label>
                    {/* Outside the label: its text would join the checkbox name */}
                    <span
                      className={styles.deckInfo}
                      title={source}
                      role="img"
                      aria-label={source}
                      data-testid={`deck-info-${code}`}
                    >
                      <Icon name="info" size={16} />
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
      {status.folderFound ? (
        <p className={styles.summary} data-testid="decks-summary">
          {t.decksSummary(status.deckSize, status.skipped)}
        </p>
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
    </fieldset>
  );
};
