import { useState, type CSSProperties, type ReactNode } from 'react';

import type { PublicCard, PublicPlayer, Standing, UndoView } from '../../../shared/game';
import { Brand } from '../../shared/Brand';
import { Crown } from '../../shared/Crown';
import { DICTIONARY, type GameProblem } from '../../shared/i18n';
import { Icon } from '../../shared/Icon';
import { PlayerAvatar } from '../../shared/PlayerAvatar';
import { MEDAL_COLORS, podiumSlots, tierOf } from '../../shared/podium';
import { postAction } from '../../shared/postAction';
import { yearColor } from '../../shared/timeline';
import { ConfirmDialog } from '../ConfirmDialog';
import { UndoButton } from '../UndoButton';
import styles from './HostEnd.module.css';

const t = DICTIONARY.pl;

/** The podium has three blocks; the rest of the players go to the table. */
const PODIUM_SIZE = 3;
/** Seconds before each block grows: 3rd first, then 2nd, then 1st (a shared place grows with its number). */
const GROW_DELAY_S = { 1: 1.6, 2: 0.9, 3: 0.2 } as const;
/** Pieces of confetti over the podium; each gets its own place, colour and delay from its index. */
const CONFETTI = ['#FFD23F', '#FF6B9E', '#4FC3F7', '#B8F15A', '#FFD23F', '#B992FF', '#FF6B9E', '#3DDBB0'];
const CONFETTI_START_S = 2.2;

/** One line of the ranking: a player and the real place. */
type Row = { player: PublicPlayer; place: number };

/**
 * One block of the podium: the player (crown on 1st), the card, steal and token counts, and the block with the place.
 * @param props - The row.
 * @returns the block.
 */
const PodiumSlot = ({ player, place }: Row): ReactNode => {
  const tier = tierOf(place);
  const style = {
    '--delay': `${GROW_DELAY_S[tier]}s`,
    '--medal': MEDAL_COLORS[tier - 1],
  } as CSSProperties;
  return (
    <div
      className={`${styles.slot} ${tier === 1 ? styles.tier1 : tier === 3 ? styles.tier3 : ''}`}
      style={style}
      data-testid="end-podium-slot"
      data-place={place}
    >
      <div className={styles.who}>
        {tier === 1 && <Crown width={48} className={styles.crown} />}
        <PlayerAvatar avatar={player.avatar} className={styles.slotAvatar} />
        <span className={styles.slotName} data-testid="end-podium-name">
          {player.name}
        </span>
        <span className={styles.slotStats}>
          {t.endPodiumStats(player.timeline.length, player.stats.steals, player.tokens)}
        </span>
      </div>
      <div className={styles.block}>{place}</div>
    </div>
  );
};

/**
 * The end screen on the TV (docs/mockups/Host-End.dc.html): the podium of the first three rows of the ranking (a shared
 * place keeps its real number, so 1, 1, 3 shows two gold blocks), the other players with their timelines, and the last
 * song in the header. "Zagraj jeszcze raz" goes back to the lobby with the same players (after a question). The
 * mockup's "Zmień ustawienia" is the same step, because the lobby is where the settings are, so there is one button.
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
  const rows = standings.flatMap(({ playerId, place }): Row[] => {
    const player = players.find(({ id }) => id === playerId);
    return player ? [{ player, place }] : [];
  });
  const rest = rows.slice(PODIUM_SIZE);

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

      <section className={styles.podium} aria-label={t.endPodium} data-testid="end-winner">
        <h1 className={styles.heading}>{t.endResults}</h1>
        {podiumSlots(rows).map((row) => (
          <PodiumSlot key={row.player.id} {...row} />
        ))}
        <span className={styles.confetti} aria-hidden="true">
          {CONFETTI.map((color, i) => (
            <i
              key={i}
              style={
                {
                  '--left': `${22 + i * 7}%`,
                  '--color': color,
                  '--fall-delay': `${CONFETTI_START_S + ((i * 0.37) % 1.2)}s`,
                } as CSSProperties
              }
            />
          ))}
        </span>
      </section>

      {rest.length > 0 && (
        <section className={styles.table} aria-label={t.endRest}>
          <div className={`${styles.row} ${styles.head}`}>
            <span>{t.endColumns.place}</span>
            <span>{t.endColumns.player}</span>
            <span>{t.endColumns.timeline}</span>
            <span className={styles.number}>{t.endColumns.right}</span>
            <span className={styles.number}>{t.endColumns.steals}</span>
            <span className={styles.number}>{t.endColumns.tokens}</span>
          </div>
          {rest.map(({ player, place }, k) => (
            <div
              key={player.id}
              className={styles.row}
              style={{ '--delay': `${k * 0.12}s` } as CSSProperties}
              data-testid="end-row"
              data-place={place}
            >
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
      )}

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
