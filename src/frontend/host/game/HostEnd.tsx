import { useState, type CSSProperties, type ReactNode } from 'react';

import type { PublicPlayer, Standing, UndoView } from '../../../shared/game';
import { Brand } from '../../shared/Brand';
import { DICTIONARY, type GameProblem } from '../../shared/i18n';
import { Icon } from '../../shared/Icon';
import { PlayerAvatar } from '../../shared/PlayerAvatar';
import { postAction } from '../../shared/postAction';
import { yearColor } from '../../shared/timeline';
import { ConfirmDialog } from '../ConfirmDialog';
import { UndoButton } from '../UndoButton';
import styles from './HostEnd.module.css';

const t = DICTIONARY.pl;

/** Colours of the confetti: colours of the cards. */
const CONFETTI = ['#FFD23F', '#FF6B9E', '#3DDBB0', '#4FC3F7', '#B992FF', '#FFA43A', '#B8F15A'];
/** Pieces of confetti; each gets its own place and delay from its index (no random: the same on every render). */
const CONFETTI_COUNT = 21;
const CONFETTI_COLUMNS = 7;

/**
 * Falling confetti behind the winner. CSS only; it stops with `prefers-reduced-motion`.
 * @returns the pieces.
 */
const Confetti = (): ReactNode => (
  <div className={styles.confetti} aria-hidden="true">
    {Array.from({ length: CONFETTI_COUNT }, (_, i) => (
      <span
        key={i}
        className={styles.piece}
        style={
          {
            '--left': `${(i % CONFETTI_COLUMNS) * 14 + (i % 3) * 4 + 2}%`,
            '--delay': `${(i * 0.37) % 2.4}s`,
            '--color': CONFETTI[i % CONFETTI.length],
          } as CSSProperties
        }
      />
    ))}
  </div>
);

/**
 * One big number with its caption.
 * @param props - The number and the caption.
 * @returns the tile.
 */
const Stat = ({ value, label }: { value: number; label: string }): ReactNode => (
  <div className={styles.stat}>
    <span className={styles.statValue}>{value}</span>
    <span className={styles.statLabel}>{label}</span>
  </div>
);

/**
 * The end screen on the TV (docs/mockups/Host-End.dc.html): the winner (or the winners of a shared first place) with a
 * short animation, the stats of the winner, and every player's timeline and stats.
 * "Zagraj jeszcze raz" goes back to the lobby with the same players (after a question). The mockup's "Zmień ustawienia"
 * is the same step, because the lobby is where the settings are, so there is one button.
 * @param props - Everyone at the table, the ranking, the rounds played and the late players who never took a turn.
 * @returns the screen.
 */
export const HostEnd = ({
  players,
  standings,
  rounds,
  pending,
  undo,
}: {
  players: PublicPlayer[];
  standings: Standing[];
  rounds: number;
  pending: string[];
  undo: UndoView | null;
}): ReactNode => {
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<GameProblem | null>(null);
  const rows = standings.flatMap(({ playerId, place }) => {
    const player = players.find(({ id }) => id === playerId);
    return player ? [{ player, place }] : [];
  });
  const winners = rows.filter(({ place }) => place === 1).map(({ player }) => player);
  const [first] = winners;
  // Shared first place: cards and tokens are equal, but the steals may differ, so no single number fits
  const alone = winners.length === 1;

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
    <div className={styles.board} data-testid="host-end">
      <header className={styles.header}>
        <Brand tv />
        <span className={styles.headerText}>{t.endHeader(rounds)}</span>
      </header>

      <section className={styles.winner} data-testid="end-winner">
        <Confetti />
        <span className={styles.trophy}>
          <Icon name="trophy" size={96} strokeWidth={1.6} />
        </span>
        <div className={styles.winnerText}>
          <span className={styles.wins}>{t.endWins(winners.length)}</span>
          <h1 className={styles.winnerName} data-testid="end-winner-names">
            {winners.map(({ name }) => name).join(' · ')}
          </h1>
        </div>
        {first && (
          <div className={styles.stats}>
            <Stat value={first.timeline.length} label={t.endCards} />
            {alone && <Stat value={first.stats.steals} label={t.endSteals} />}
            <Stat value={first.tokens} label={t.endTokens} />
          </div>
        )}
      </section>

      <section className={styles.table} aria-label={t.endHeader(rounds)}>
        <div className={`${styles.row} ${styles.head}`}>
          <span>{t.endColumns.place}</span>
          <span>{t.endColumns.player}</span>
          <span>{t.endColumns.timeline}</span>
          <span className={styles.number}>{t.endColumns.right}</span>
          <span className={styles.number}>{t.endColumns.steals}</span>
          <span className={styles.number}>{t.endColumns.tokens}</span>
        </div>
        {rows.map(({ player, place }) => (
          <div key={player.id} className={styles.row} data-testid="end-row" data-place={place}>
            <span className={styles.place}>{place}</span>
            <span className={styles.name}>
              <PlayerAvatar avatar={player.avatar} className={styles.avatar} />
              <span className={styles.nameText}>{player.name}</span>
              {pending.includes(player.id) && <span className={styles.late}>{t.endWaiting}</span>}
            </span>
            <div className={styles.years}>
              {player.timeline.map((card, i) => (
                <span key={i} className={styles.year} style={{ background: yearColor(card.year) }}>
                  {card.year}
                </span>
              ))}
            </div>
            <span className={styles.number}>{player.stats.right}</span>
            <span className={styles.number}>{player.stats.steals}</span>
            <span className={styles.number}>{player.tokens}</span>
          </div>
        ))}
      </section>

      <footer className={styles.footer}>
        {problem && (
          <span className={styles.problem} role="alert" data-testid="end-problem">
            {t.gameErrors[problem]}
          </span>
        )}
        <UndoButton undo={undo} className={styles.ghost} onProblem={setProblem} />
        <button type="button" className={styles.again} data-testid="play-again" onClick={() => setAsking(true)}>
          <Icon name="rotate-ccw" size={18} strokeWidth={2.5} />
          {t.playAgain}
        </button>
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
