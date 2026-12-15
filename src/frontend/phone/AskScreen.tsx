import { useId, type ReactNode } from 'react';

import type { Dictionary } from '../shared/i18n';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Tokens } from '../ui/Tokens';
import styles from './AskScreen.module.css';

/**
 * A question with two big answers (canvas `Phone-Mini`, layout `askA`): a yellow chip with a token (what it costs or
 * wins), the question, a lead, and NIE / TAK. The token trade, the skip and the ask step of the title use it.
 * @param props - Texts, something small over the chip (a clock), the chip, question and lead, whether an answer is on
 * its way, and the two answers.
 * @returns the question, centred in the task area.
 */
export const AskScreen = ({
  t,
  top,
  chip,
  title,
  lead,
  busy = false,
  onNo,
  onYes,
}: {
  t: Dictionary;
  top?: ReactNode;
  chip: ReactNode;
  title: ReactNode;
  lead?: ReactNode;
  /** An answer is on its way: both buttons are off. */
  busy?: boolean;
  onNo: () => void;
  onYes: () => void;
}): ReactNode => {
  const titleId = useId();
  return (
    <div className={styles.ask} role="alertdialog" aria-labelledby={titleId} data-testid="ask">
      <div className={styles.head}>
        {top}
        <Chip tone="yellow" className={styles.chip}>
          <span aria-hidden="true">
            <Tokens count={1} max={1} size="md" />
          </span>
          {chip}
        </Chip>
        <h1 id={titleId} className={styles.title}>
          {title}
        </h1>
        {lead && <p className={styles.lead}>{lead}</p>}
      </div>
      <div className={styles.answers}>
        <Button size="xl" icon="x" className={styles.answer} disabled={busy} data-testid="ask-no" onClick={onNo}>
          {t.spendNo}
        </Button>
        <Button
          variant="primary"
          size="xl"
          icon="check"
          className={styles.answer}
          disabled={busy}
          data-testid="ask-yes"
          onClick={onYes}
        >
          {t.confirmYes}
        </Button>
      </div>
    </div>
  );
};
