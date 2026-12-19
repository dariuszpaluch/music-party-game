import { useState, type ReactNode } from 'react';

import type { PublicCard, PublicPlayer, Standing, UndoView } from '../../../shared/game';
import type { GameProblem } from '../../shared/i18n';
import { postAction } from '../../shared/postAction';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Logo } from '../../ui/Logo';
import { ConfirmDialog } from '../ConfirmDialog';
import { useTvText } from '../tvLang';
import { UndoButton } from '../UndoButton';
import { EndChart } from './EndChart';
import { rowsOf } from './endScreen';
import { Runners, WinnerCard } from './EndWinner';
import styles from './TvEnd.module.css';

const RUNNER_COUNT = 2;

export const TvEnd = ({
  players,
  standings,
  rounds,
  turnSkip,
  undo,
  lastSong,
}: {
  players: PublicPlayer[];
  standings: Standing[];
  rounds: number;
  turnSkip: string[];
  undo: UndoView | null;
  lastSong: PublicCard | null;
}): ReactNode => {
  const t = useTvText();
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<GameProblem | null>(null);
  const rows = rowsOf(players, standings);
  const [winner, ...others] = rows;

  const endGame = (): void => {
    setSending(true);
    postAction('/api/host/game/end-game')
      .then((error) => {
        setProblem(error);

        if (!error) {
          setAsking(false);
        }
      })
      .finally(() => setSending(false));
  };

  return (
    <div className={styles.board} data-testid="tv-end" data-led>
      <header className={styles.header}>
        <Logo />
        <div className={styles.headerRight}>
          {lastSong && (
            <span className={styles.lastSong} role="status" data-testid="end-last-song">
              <span className={styles.lastIcon}>
                <Icon name="music" size={14} strokeWidth={2.5} />
              </span>
              {t.endLastSong(`${lastSong.artist} · ${lastSong.title} (${lastSong.year})`)}
            </span>
          )}
          <span className={styles.headerText}>{t.endHeader(rounds)}</span>
        </div>
      </header>

      <main className={styles.main}>
        <section className={styles.left} aria-label={t.endWinner}>
          {winner && <WinnerCard {...winner} />}
          {others.length > 0 && <Runners rows={others.slice(0, RUNNER_COUNT)} />}
        </section>
        <EndChart rows={rows} turnSkip={turnSkip} />
      </main>

      <footer className={styles.footer}>
        {problem && (
          <span className={styles.problem} role="alert" data-testid="end-problem">
            {t.gameErrors[problem]}
          </span>
        )}
        <UndoButton undo={undo} onProblem={setProblem} />
        <Button variant="primary" icon="rotate-ccw" data-testid="ranking-end-game" onClick={() => setAsking(true)}>
          {t.rankingEndGame}
        </Button>
      </footer>

      {asking && (
        <ConfirmDialog
          title={t.rankingEndGameTitle}
          lead={t.rankingEndGameLead}
          busy={sending}
          onConfirm={endGame}
          onCancel={() => setAsking(false)}
        />
      )}
    </div>
  );
};
