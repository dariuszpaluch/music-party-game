import { useState, type FormEvent, type ReactNode } from 'react';

import { NAME_MAX_LENGTH } from '../../../shared/game';
import { shapeName } from '../../shared/name';
import { Button } from '../../ui/Button';
import { Input } from '../../ui/Input';
import { useTvText } from '../tvLang';
import { useTvHostActions } from '../useTvHostActions';
import styles from './QuickAdd.module.css';

export const QuickAdd = (): ReactNode => {
  const t = useTvText();
  const [name, setName] = useState('');
  const { actions, sending, joinProblem } = useTvHostActions();

  const add = (event: FormEvent): void => {
    event.preventDefault();
    void actions.addPlayer({ name }).then((result) => {
      if (result === 'accepted') {
        setName('');
      }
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
          error={joinProblem ? t.joinErrors[joinProblem] : undefined}
          onChange={(event) => setName(shapeName(event.target.value))}
        />
        <Button type="submit" variant="tonal" size="xl" icon="plus" data-testid="quick-add" disabled={sending}>
          {t.addPhoneless}
        </Button>
      </div>
    </form>
  );
};
