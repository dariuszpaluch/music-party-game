import type { CSSProperties, ReactNode } from 'react';

import type { PlayerView, PublicPlayer, Standing, TableView } from '../../shared/game';
import { Crown } from '../shared/Crown';
import type { Dictionary } from '../shared/i18n';
import { PlayerAvatar } from '../shared/PlayerAvatar';
import { confettiFor, heroKind, MEDAL_COLORS, podiumSlots, tierOf } from '../shared/podium';
import styles from './PhoneEnd.module.css';
import { PhoneTiles } from './PhoneTiles';

/** One line of the ranking: a player and the real place. */
type Row = { player: PublicPlayer; place: number };

/** The podium has three blocks; the rest of the players go to the list. */
const PODIUM_SIZE = 3;
/** Heights of the blocks (px) and the seconds before each one grows (3rd first), by tier. */
const BLOCK_HEIGHT = { 1: 58, 2: 44, 3: 32 } as const;
const BLOCK_DELAY_S = { 1: 2, 2: 1.5, 3: 1 } as const;

/**
 * Falling confetti: the amount, speed and look depend on my place. CSS only; reduced motion hides it.
 * @param props - My place.
 * @returns the pieces, or nothing below 3rd place.
 */
const Confetti = ({ place }: { place: number }): ReactNode => {
  const plan = confettiFor(place);
  if (!plan) return null;
  return (
    <span className={styles.confetti} aria-hidden="true" data-testid="phone-end-confetti" data-count={plan.count}>
      {Array.from({ length: plan.count }, (_, i) => (
        <i
          key={i}
          className={`${styles[plan.shapes[i % plan.shapes.length]]} ${plan.sway ? styles.swaying : styles.falling}`}
          style={
            {
              left: `${Math.round(((i * 37) % 100) * 0.94 + 2)}%`,
              background: plan.colors[i % plan.colors.length],
              animationDuration: `${(plan.seconds + (i % 4) * 0.35).toFixed(2)}s`,
              animationDelay: `${((i * 0.53) % 3).toFixed(2)}s`,
            } as CSSProperties
          }
        />
      ))}
    </span>
  );
};

/**
 * The phone after the last round (docs/mockups/Phone-End.dc.html): a hero card for my place (1st "Wygrywasz!", 2nd and
 * 3rd "jesteś na podium", the rest "Twój wynik"), my cards and tokens, the ranking as a podium of the first three rows
 * (a shared place keeps its real number) and a list of the others, and confetti by place.
 * @param props - Texts, my view, the table (for the target) and the ranking.
 * @returns the screen.
 */
export const PhoneEnd = ({
  t,
  view,
  table,
  standings,
}: {
  t: Dictionary;
  view: PlayerView;
  table: TableView;
  standings: Standing[];
}): ReactNode => {
  const { me, players } = view;
  const rows = standings.flatMap(({ playerId, place }): Row[] => {
    const player = players.find(({ id }) => id === playerId);
    return player ? [{ player, place }] : [];
  });
  const mine = rows.find(({ player }) => player.id === me.id);
  const rest = rows.slice(PODIUM_SIZE);
  const kind = mine ? heroKind(mine.place) : null;
  const label = ({ player }: Row): string => (player.id === me.id ? `${player.name} (${t.endYou})` : player.name);
  const medal = (place: number): string => MEDAL_COLORS[tierOf(place) - 1];

  return (
    <section className={styles.end} data-testid="phone-end">
      {/* Joined after the end: no place and no cards in this game */}
      {mine && kind ? (
        <>
          <div
            className={styles.hero}
            style={{ '--medal': medal(mine.place) } as CSSProperties}
            data-testid="phone-end-hero"
            data-kind={kind}
          >
            <PlayerAvatar avatar={me.avatar} className={styles.heroAvatar} />
            <div className={styles.heroText}>
              <span className={styles.heroSub}>{t.endHero[kind].sub}</span>
              <h1 className={styles.heroTitle} data-testid="phone-end-title">
                {kind === 'winner' ? t.endHero.winner.title : t.endPhonePlace(mine.place)}
              </h1>
            </div>
          </div>
          <PhoneTiles t={t} me={me} target={table.target} />
        </>
      ) : null}

      <h2 className={styles.ranking}>{t.endRanking}</h2>
      <div className={styles.podium} data-testid="phone-end-podium">
        {podiumSlots(rows).map((row) => {
          const tier = tierOf(row.place);
          return (
            <div
              key={row.player.id}
              className={`${styles.slot} ${tier === 1 ? styles.tier1 : ''}`}
              // The ring of the medal; mine is white
              style={
                {
                  '--ring': row.player.id === me.id ? '#F4F1EA' : medal(row.place),
                  '--delay': `${BLOCK_DELAY_S[tier]}s`,
                } as CSSProperties
              }
              data-place={row.place}
            >
              {tier === 1 && <Crown width={28} className={styles.crown} />}
              <PlayerAvatar avatar={row.player.avatar} className={styles.slotAvatar} />
              <span className={styles.slotName}>{label(row)}</span>
              <span className={styles.slotCards}>
                {row.player.timeline.length} {t.endCardsShort}
              </span>
              <div
                className={styles.block}
                style={
                  {
                    height: BLOCK_HEIGHT[tier],
                    '--medal': medal(row.place),
                  } as CSSProperties
                }
              >
                {row.place}
              </div>
            </div>
          );
        })}
      </div>
      {rest.length > 0 && (
        <ol className={styles.list} start={PODIUM_SIZE + 1} data-testid="phone-end-list">
          {rest.map((row, k) => (
            <li
              key={row.player.id}
              className={`${styles.item} ${row.player.id === me.id ? styles.mine : ''}`}
              style={{ '--delay': `${2.7 + k * 0.12}s` } as CSSProperties}
              data-place={row.place}
            >
              <span className={styles.itemPlace}>{row.place}</span>
              <PlayerAvatar avatar={row.player.avatar} className={styles.itemAvatar} />
              <span className={styles.itemName}>{label(row)}</span>
              <span className={styles.itemCards}>
                {row.player.timeline.length}
                <span className={styles.itemUnit}> {t.endCardsShort}</span>
              </span>
            </li>
          ))}
        </ol>
      )}

      <p className={styles.wait}>{t.endPhoneWait}</p>
      {mine && <Confetti place={mine.place} />}
    </section>
  );
};
