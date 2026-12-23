import { useState, type FormEvent, type ReactNode } from 'react';

import { NAME_MAX_LENGTH } from '../../../shared/game';
import type { JoinProblem } from '../../shared/i18n';
import { shapeName } from '../../shared/name';
import { Button } from '../../ui/Button';
import { Input } from '../../ui/Input';
import { tvHost } from '../tvHost';
import { useTvText } from '../tvLang';
import styles from './QuickAdd.module.css';

export const QuickAdd = (): ReactNode => {
  const t = useTvText();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<JoinProblem | null>(null);

  const add = (event: FormEvent): void => {
    event.preventDefault();

    if (busy) {
      return;
    }

    setBusy(true);
    void tvHost.addPlayer(name).then((refused) => {
      setProblem(refused);

      if (!refused) {
        setName('');
      }

      setBusy(false);
    });
  };

  return (
    <form className={styles.add} onSubmit={add} noValidate>
      <div className={styles.addRow}>
        <Input
          className={styles.addInput}
          size="lg"
          aria-label={t.addPhonelessTitle}
          data-testid="quick-add-name"
          type="text"
          value={name}
          maxLength={NAME_MAX_LENGTH}
          placeholder={t.quickAddPlaceholder}
          autoComplete="off"
          error={problem ? t.joinErrors[problem] : undefined}
          onChange={(event) => setName(shapeName(event.target.value))}
        />
        <Button type="submit" variant="tonal" size="xl" icon="plus" data-testid="quick-add" disabled={busy}>
          {t.addPhoneless}
        </Button>
      </div>
    </form>
  );
};
