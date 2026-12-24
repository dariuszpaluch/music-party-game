import type { CSSProperties, ReactNode } from 'react';

import type { Row } from '../../../shared/standingRows';
import styles from './EndWinner.module.css';
import { RunnerCard } from './RunnerCard';

const RUNNER_START_S = 0.9;
const RUNNER_STEP_S = 0.25;

export const Runners = ({ rows }: { rows: Row[] }): ReactNode => (
  <div className={styles.runners} style={{ '--count': rows.length } as CSSProperties}>
    {rows.map((row, i) => (
      <RunnerCard key={row.player.id} {...row} delay={RUNNER_START_S + i * RUNNER_STEP_S} />
    ))}
  </div>
);
