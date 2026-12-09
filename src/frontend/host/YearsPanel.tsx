import { useState, type ReactNode } from 'react';

import { FIXED_YEAR_MAX, FIXED_YEAR_MIN, type UnsureItem } from '../../shared/years';
import { DICTIONARY } from '../shared/i18n';
import styles from './SettingsPanel.module.css';
import { useYears } from './useYears';

const t = DICTIONARY.pl;

/**
 * One unsure year: what the sources say and a field for the right year.
 * @param props - The row and the save function.
 * @returns the list item.
 */
const UnsureRow = ({ item, onSave }: { item: UnsureItem; onSave: (year: number) => void }): ReactNode => {
  const [value, setValue] = useState('');
  const year = Number(value);
  const valid = Number.isInteger(year) && year >= FIXED_YEAR_MIN && year <= FIXED_YEAR_MAX;
  return (
    <li className={styles.unsureRow} data-testid={`unsure-${item.trackId}`}>
      <div className={styles.unsureSong}>
        <strong>{item.artist}</strong> - {item.title}
      </div>
      <div className={styles.unsureFacts}>
        {t.yearsCsv} {item.csvYear}
        {item.mbYear !== undefined && ` · ${t.yearsMb} ${item.mbYear}`} · {t.yearsReasons[item.reason]}
      </div>
      <form
        className={styles.unsureForm}
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) onSave(year);
        }}
      >
        <input
          className={styles.yearInput}
          type="number"
          inputMode="numeric"
          min={FIXED_YEAR_MIN}
          max={FIXED_YEAR_MAX}
          aria-label={t.yearsInputLabel(item.title)}
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
        <button type="submit" className={styles.saveYear} disabled={!valid}>
          {t.yearsSave}
        </button>
      </form>
    </li>
  );
};

/**
 * The original-year part of the settings: the MusicBrainz check with its progress, and the unsure years to fix.
 * @returns the section.
 */
export const YearsPanel = (): ReactNode => {
  const { status, failed, start, fix } = useYears();
  // Closed by default: the TV shows the settings while guests watch, and the list names real deck songs
  const [open, setOpen] = useState(false);
  if (!status) return failed ? <p className={styles.problem}>{t.yearsFailed}</p> : null;
  const { job, unsure } = status;
  return (
    <section className={styles.years} data-testid="years">
      <button
        type="button"
        className={styles.test}
        data-testid="years-check"
        disabled={job.running}
        onClick={() => void start()}
      >
        {job.running ? t.yearsChecking : t.yearsCheck}
      </button>
      <p className={styles.summary} data-testid="years-progress">
        {t.yearsProgress(job.done, job.total, job.unsure)}
      </p>
      {job.stopped && !job.running && (
        <p className={styles.problem} role="alert" data-testid="years-stopped">
          {t.yearsStopped}
        </p>
      )}
      {failed && (
        <p className={styles.problem} role="alert">
          {t.yearsFailed}
        </p>
      )}
      {job.unsure > 0 && (
        <>
          <h3 className={styles.legend} data-testid="unsure-title">
            {t.yearsUnsureTitle(unsure.length)}
          </h3>
          <button
            type="button"
            className={styles.test}
            data-testid="unsure-toggle"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? t.yearsUnsureHide : t.yearsUnsureShow}
          </button>
          {open && (
            <ul className={styles.unsureList} data-testid="unsure-list">
              {unsure.map((item) => (
                <UnsureRow key={item.trackId} item={item} onSave={(year) => void fix(item.trackId, year)} />
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
};
