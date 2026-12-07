import { Fragment, useState, type ReactNode } from 'react';
import { ANSWER_MAX_LENGTH, type PublicPlayer } from '../../shared/game';
import { DICTIONARY, type GameProblem } from '../shared/i18n';
import { postAction } from '../shared/postAction';
import { decadeColor, gapBounds } from '../shared/timeline';
import { Modal } from './Modal';
import styles from './PlayForDialog.module.css';

const t = DICTIONARY.pl;

/**
 * "Zagraj za gracza": the host picks the gap (and may type the answer) for the active player, who has no phone or
 * does not answer. It is the same lock-in as the phone's; the TV shows the result. "Zatwierdź" is the confirmation.
 * @param props - The active player and what to do when closed.
 * @returns the dialog.
 */
export const PlayForDialog = ({ active, onClose }: { active: PublicPlayer; onClose: () => void }): ReactNode => {
  const [gap, setGap] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<GameProblem | null>(null);
  const { timeline } = active;

  const submit = (): void => {
    if (gap === null || busy) return;
    setBusy(true);
    void postAction('/api/host/game/play-for', { gap, title, artist }).then((refused) => {
      setBusy(false);
      setProblem(refused);
      if (!refused) onClose();
    });
  };

  const gapButton = (index: number): ReactNode => (
    <button
      type="button"
      role="radio"
      aria-checked={gap === index}
      className={gap === index ? `${styles.gap} ${styles.picked}` : styles.gap}
      data-testid={`play-for-gap-${index}`}
      onClick={() => setGap(index)}
    >
      {gap === index ? t.gapPicked(gapBounds(timeline, index)) : t.gapLabel(gapBounds(timeline, index))}
    </button>
  );

  return (
    <Modal title={t.playForTitle(active.name)} onClose={onClose} testId="play-for-dialog">
      <p className={styles.lead}>{t.playForLead}</p>
      <div role="radiogroup" aria-label={t.pickGapGroup} className={styles.timeline}>
        {timeline.map((card, i) => (
          // The timeline only grows by one card per turn; the index is a stable enough key
          <Fragment key={i}>
            {gapButton(i)}
            <div className={styles.card} style={{ background: decadeColor(card.year) }}>
              <span className={styles.year}>{card.year}</span>
              <span className={styles.song}>{card.title}</span>
            </div>
          </Fragment>
        ))}
        {gapButton(timeline.length)}
      </div>
      <div className={styles.fields}>
        <label className={styles.field}>
          <span>{t.titleLabel}</span>
          <input
            className={styles.input}
            data-testid="play-for-title"
            type="text"
            value={title}
            maxLength={ANSWER_MAX_LENGTH}
            placeholder={t.optional}
            autoComplete="off"
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <label className={styles.field}>
          <span>{t.artistLabel}</span>
          <input
            className={styles.input}
            data-testid="play-for-artist"
            type="text"
            value={artist}
            maxLength={ANSWER_MAX_LENGTH}
            placeholder={t.optional}
            autoComplete="off"
            onChange={(event) => setArtist(event.target.value)}
          />
        </label>
      </div>
      {problem && (
        <p className={styles.problem} role="alert" data-testid="play-for-problem">
          {t.gameErrors[problem]}
        </p>
      )}
      <div className={styles.buttons}>
        <button type="button" className={styles.cancel} data-testid="play-for-cancel" onClick={onClose}>
          {t.confirmNo}
        </button>
        <button
          type="button"
          className={styles.submit}
          data-testid="play-for-submit"
          disabled={gap === null || busy}
          onClick={submit}
        >
          {t.playForSubmit}
        </button>
      </div>
    </Modal>
  );
};
