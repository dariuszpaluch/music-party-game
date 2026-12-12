import { useState, type ReactNode } from 'react';

import type { PublicCard, PublicPlayer, Standing, UndoView } from '../../../shared/game';
import { DICTIONARY, type GameProblem } from '../../shared/i18n';
import { postAction } from '../../shared/postAction';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Logo } from '../../ui/Logo';
import { ConfirmDialog } from '../ConfirmDialog';
import { UndoButton } from '../UndoButton';
import { EndChart } from './EndChart';
import { rowsOf } from './endScreen';
import { Runners, WinnerCard } from './EndWinner';
import styles from './HostEnd.module.css';

const t = DICTIONARY.pl;

/** Rows 2 and 3 of the ranking get a small card next to the winner's. */
const RUNNER_COUNT = 2;

/**
 * The end screen on the TV (docs/mockups/Host-End.dc.html): the winner's card with a record, small cards for ranking
 * rows 2 and 3 (the record colour follows the real place, so 1, 1, 3 gives gold, gold, bronze), the "Lista przebojów"
 * with every player, and the last song in the header. "Zagraj jeszcze raz" goes back to the lobby with the same
 * players (after a question). The mockup's "Zmień ustawienia" is the same step, because the lobby is where the
 * settings are, so there is one button.
 * @param props - Everyone at the table, the ranking, the rounds played, the late players who never took a turn, the last song.
 * @returns the screen.
 */
export const HostEnd = ({
  players,
  standings,
  rounds,
  pending,
  undo,
  lastSong,
}: {
  players: PublicPlayer[];
  standings: Standing[];
  rounds: number;
  pending: string[];
  undo: UndoView | null;
  lastSong: PublicCard | null;
}): ReactNode => {
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<GameProblem | null>(null);
  const rows = rowsOf(players, standings);
  const [winner, ...others] = rows;

  const playAgain = (): void => {
    setSending(true);
    postAction('/api/host/game/restart')
      .then((error) => {
        setProblem(error);
        if (!error) setAsking(false);
      })
      .finally(() => setSending(false));
  };

  return (
    <div className={styles.board} data-testid="host-end" data-led>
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
        <EndChart rows={rows} pending={pending} />
      </main>

      <footer className={styles.footer}>
        {problem && (
          <span className={styles.problem} role="alert" data-testid="end-problem">
            {t.gameErrors[problem]}
          </span>
        )}
        <UndoButton undo={undo} onProblem={setProblem} />
        <Button variant="primary" icon="rotate-ccw" data-testid="play-again" onClick={() => setAsking(true)}>
          {t.playAgain}
        </Button>
      </footer>

      {asking && (
        <ConfirmDialog
          title={t.playAgainTitle}
          lead={t.playAgainLead}
          busy={sending}
          onConfirm={playAgain}
          onCancel={() => setAsking(false)}
        />
      )}
    </div>
  );
};
