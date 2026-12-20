import type { ReactNode } from 'react';

import { Button } from '../ui/Button';
import styles from './ConfirmDialog.module.css';
import { Modal } from './Modal';
import { useTvText } from './tvLang';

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
}): ReactNode => {
  const t = useTvText();

  return (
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
};
