import type { ReactNode } from 'react';

import { DICTIONARY } from '../shared/i18n';
import { Button } from '../ui/Button';
import styles from './ConfirmDialog.module.css';
import { Modal } from './Modal';

const t = DICTIONARY.pl;

/**
 * "Are you sure?" for a host action: names the action and the player, "Tak" runs it, "Anuluj" closes it.
 * @param props - The question, one line of detail, what "Tak" does and what closes the dialog.
 * @returns the dialog.
 */
export const ConfirmDialog = ({
  title,
  lead,
  busy,
  onConfirm,
  onCancel,
}: {
  title: string;
  lead: string;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}): ReactNode => (
  <Modal title={title} onClose={onCancel} testId="confirm-dialog" small>
    <p className={styles.lead}>{lead}</p>
    <div className={styles.buttons}>
      <Button variant="secondary" data-testid="confirm-no" onClick={onCancel}>
        {t.confirmNo}
      </Button>
      <Button variant="primary" data-testid="confirm-yes" disabled={busy} onClick={onConfirm}>
        {t.confirmYes}
      </Button>
    </div>
  </Modal>
);
