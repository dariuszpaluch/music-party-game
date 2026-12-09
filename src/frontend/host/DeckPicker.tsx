import type { ReactNode } from 'react';

import { EDITIONS, type EditionCode } from '../../shared/decks';
import { DICTIONARY } from '../shared/i18n';
import styles from './SettingsPanel.module.css';
import { useDecks } from './useDecks';

const t = DICTIONARY.pl;

/**
 * The deck part of the settings: a checkbox for each of the 12 editions with its card count, and the size of the
 * deck they make. At least one stays picked.
 * @returns the fieldset.
 */
export const DeckPicker = (): ReactNode => {
  const { status, failed, saving, pick } = useDecks();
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
      <div className={styles.deckGrid}>
        {EDITIONS.map(({ code, name }) => {
          const edition = status.editions.find((e) => e.code === code);
          const checked = status.picked.includes(code);
          return (
            <label key={code} className={styles.deck} data-testid={`deck-${code}`}>
              <input
                type="checkbox"
                checked={checked}
                // The last picked one stays: a game needs a deck
                // A second tap while a save runs would compute from the old pick
                disabled={saving || !edition?.available || (checked && status.picked.length === 1)}
                onChange={(event) => toggle(code, event.target.checked)}
              />
              <span>
                {name.pl}
                <span className={styles.count}>
                  {edition?.available
                    ? edition.cards
                    : status.folderFound && (edition?.broken ? t.decksFileBroken : t.decksFileMissing)}
                </span>
              </span>
            </label>
          );
        })}
      </div>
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
