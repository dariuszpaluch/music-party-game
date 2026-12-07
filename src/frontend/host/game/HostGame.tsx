import { useState, type ReactNode } from 'react';
import { EDITIONS } from '../../../shared/decks';
import type { HostView, PublicPlayer, TableView } from '../../../shared/game';
import { Brand } from '../../shared/Brand';
import { DICTIONARY, type GameProblem } from '../../shared/i18n';
import { Icon } from '../../shared/Icon';
import { postAction } from '../../shared/postAction';
import { useMusic } from '../useMusic';
import styles from './HostGame.module.css';
import { RevealMain } from './RevealMain';
import { TurnMain } from './TurnMain';

const t = DICTIONARY.pl;

/** A host view of a running game. */
export type GameView = HostView & { table: TableView };

/**
 * The player after the active one in the turn order.
 * @param table - The table.
 * @param players - Everyone at the table.
 */
const nextPlayerOf = ({ order, turn }: TableView, players: PublicPlayer[]): PublicPlayer | undefined =>
  players.find(({ id }) => id === order[(order.indexOf(turn.playerId) + 1) % order.length]);

/**
 * The speaker and the volume in the header: half of the setting while guessing, the setting (louder) after the reveal.
 * @param props - Whether the song is revealed.
 * @returns the speaker line, or nothing while the status loads.
 */
const SpeakerStatus = ({ revealed }: { revealed: boolean }): ReactNode => {
  const { status } = useMusic();
  if (!status?.speaker) return null;
  const percent = revealed ? status.volume : Math.round(status.volume / 2);
  return (
    <div className={styles.speaker} data-testid="speaker-status">
      <Icon name={revealed ? 'volume-2' : 'volume-1'} size={20} />
      <span>{status.speaker.name}</span>
      <span className={styles.volumeBar}>
        <span className={revealed ? styles.volumeLoud : styles.volumeFill} style={{ width: `${percent}%` }} />
      </span>
      <span>{revealed ? t.louder : `${percent}%`}</span>
    </div>
  );
};

/**
 * The host screen during the game (docs/mockups/Main.dc.html and Host-Reveal.dc.html, without steal):
 * header, the turn or the reveal, and the host controls with "Next".
 * @param props - The host view of a running game.
 * @returns the screen.
 */
export const HostGame = ({ view }: { view: GameView }): ReactNode => {
  const { table, players } = view;
  const { turn } = table;
  const revealed = turn.reveal !== null;
  const active = players.find(({ id }) => id === turn.playerId);
  const nextPlayer = nextPlayerOf(table, players);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<GameProblem | null>(null);
  const editions = table.editions.map((code) => EDITIONS.find((edition) => edition.code === code)?.name.pl ?? code);

  const judge = (accepted: boolean): void => {
    setSending(true);
    postAction('/api/host/game/answer', { accepted })
      .then(setProblem)
      .finally(() => setSending(false));
  };

  const send = (action: 'next' | 'retry'): void => {
    setSending(true);
    postAction(`/api/host/game/${action}`)
      .then(setProblem)
      .finally(() => setSending(false));
  };

  return (
    <div className={styles.board} data-testid="host-game" data-step={turn.step}>
      <header className={styles.header}>
        <Brand tv />
        {revealed ? (
          <span className={styles.headerText}>{t.revealRound(table.round)}</span>
        ) : (
          <div className={styles.pills}>
            <span className={styles.pill} data-testid="round">
              {t.round(table.round)}
            </span>
            <span className={styles.pill}>{editions.join(' + ')}</span>
          </div>
        )}
        <SpeakerStatus revealed={revealed} />
      </header>

      {view.problem && (
        <div className={styles.musicProblem} role="alert" data-testid="game-music-problem">
          <span>{t.musicProblems[view.problem]}</span>
          {!revealed && (
            <button
              type="button"
              className={styles.ghost}
              data-testid="retry-music"
              disabled={sending}
              onClick={() => send('retry')}
            >
              <Icon name="refresh-cw" size={18} />
              {t.retryMusic}
            </button>
          )}
        </div>
      )}

      {active &&
        (turn.reveal ? (
          <RevealMain active={active} gap={turn.gap ?? 0} reveal={turn.reveal} onJudge={judge} judging={sending} />
        ) : (
          <TurnMain active={active} players={players} gap={turn.gap} />
        ))}

      <footer className={styles.footer}>
        <span className={styles.footerText}>{revealed ? t.hostControlsReveal : t.hostControls}</span>
        {problem && (
          <span className={styles.footerProblem} role="alert" data-testid="next-problem">
            {problem === 'deck-empty' ? t.deckUsedUp : t.gameErrors[problem]}
          </span>
        )}
        <button
          type="button"
          className={styles.next}
          data-testid="next-turn"
          disabled={!revealed || sending}
          onClick={() => send('next')}
        >
          {revealed && nextPlayer ? t.nextPlayer(nextPlayer.name) : t.nextAfterReveal}
          <Icon name="chevron-right" size={18} strokeWidth={2.5} />
        </button>
      </footer>
    </div>
  );
};
