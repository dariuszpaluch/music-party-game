import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';

import type { PublicPlayer, RevealView } from '../../../shared/game';
import { DICTIONARY } from '../../shared/i18n';
import { Icon } from '../../shared/Icon';
import { PlayerAvatar } from '../../shared/PlayerAvatar';
import { REVEAL_SHOW_MS, type RevealKind } from '../../shared/reveal';
import { gapBounds, yearColor } from '../../shared/timeline';
import styles from './RevealAnimation.module.css';

const t = DICTIONARY.pl;

const RAY_COLORS = ['#3DDBB0', '#FFD23F', '#FF6B9E', '#4FC3F7', '#B8F15A', '#B992FF'];
const RAYS = Array.from({ length: 12 }, (_, i) => ({
  rotation: `${i * 30}deg`,
  color: RAY_COLORS[i % RAY_COLORS.length],
}));

/**
 * Tells whether the screen asks for no motion. Then the TV skips the show and goes straight to the summary.
 * @returns true under `prefers-reduced-motion: reduce`.
 */
export const prefersReducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The full-screen show of the reveal (docs/mockups/Host-Reveal-Anim.dc.html and Host-Steal.dc.html): the card flips and
 * shows the song, then the room sees a hit (rays), a miss (red flash, "Pudło" stamp) or a steal (the card flies to the thief).
 * It closes itself after the time of its kind; "Dalej" closes it at once.
 * @param props - The kind of show, the reveal, the active player, the thief (for a steal) and the close callback.
 * @returns the overlay.
 */
export const RevealAnimation = ({
  kind,
  reveal,
  active,
  thief,
  gapText,
  onDone,
}: {
  kind: RevealKind;
  reveal: RevealView;
  active: PublicPlayer;
  thief: PublicPlayer | undefined;
  /** The locked gap as years ("1983 - 1992"). */
  gapText: string;
  onDone: () => void;
}): ReactNode => {
  const { card, cover } = reveal;
  const hit = kind === 'hit';
  const stolen = kind === 'stolen' && thief !== undefined;
  const color = yearColor(card.year);
  // The parent re-renders every 100 ms with a new `onDone`: the timer must not restart with it
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const timer = setTimeout(() => done.current(), REVEAL_SHOW_MS[kind]);
    return () => clearTimeout(timer);
  }, [kind]);

  return (
    <div
      className={`${styles.overlay} ${hit ? styles.good : styles.bad} ${stolen ? styles.stolen : ''}`}
      data-testid="reveal-animation"
      data-kind={kind}
    >
      <div className={styles.show}>
        <div className={styles.stage}>
          {hit && (
            <span aria-hidden="true">
              {RAYS.map(({ rotation, color: ray }) => (
                <i
                  key={rotation}
                  className={styles.ray}
                  style={{ '--r': rotation, background: ray } as CSSProperties}
                />
              ))}
            </span>
          )}
          <div className={styles.shake}>
            <div className={styles.card}>
              <div className={`${styles.face} ${styles.front}`}>
                <span className={styles.mark}>?</span>
              </div>
              <div className={`${styles.face} ${styles.back}`} style={{ background: color }}>
                {cover ? (
                  <img src={cover} alt={t.coverAlt(card.title)} className={styles.cover} />
                ) : (
                  <Icon name="disc" size={150} strokeWidth={1.2} />
                )}
              </div>
            </div>
            {!hit && (
              <span className={styles.stamp} data-testid="reveal-stamp">
                {t.revealStamp}
              </span>
            )}
          </div>
        </div>

        <div className={styles.text}>
          <span className={styles.rise} style={{ '--d': '1.2s' } as CSSProperties}>
            <span className={styles.artist}>{card.artist}</span>
          </span>
          <span className={`${styles.rise} ${styles.year}`} style={{ '--d': '1.35s', color } as CSSProperties}>
            {card.year}
          </span>
          <span className={`${styles.rise} ${styles.title}`} style={{ '--d': '1.5s' } as CSSProperties}>
            {card.title}
          </span>
          <div className={`${styles.pop} ${styles.verdict}`} style={{ '--d': '1.9s' } as CSSProperties}>
            <PlayerAvatar avatar={active.avatar} className={styles.avatar} />
            <div className={styles.verdictText}>
              <span className={styles.verdictTitle}>
                {hit ? t.revealHitTitle(active.name) : t.revealMissTitle(active.name)}
              </span>
              <span className={styles.verdictSentence}>
                {stolen
                  ? t.stealRevealSentence(
                      t.gapShort(
                        gapBounds(
                          active.timeline,
                          reveal.steals.find((steal) => steal.playerId === thief.id)?.gap ?? 0,
                        ),
                      ),
                      thief.name,
                    )
                  : t.outcomeSentence[reveal.outcome](gapText)}
              </span>
            </div>
          </div>
        </div>
      </div>
      {!hit && <span className={styles.flash} aria-hidden="true" />}

      {stolen && (
        <div className={styles.steal} data-testid="reveal-animation-steal">
          <PlayerAvatar avatar={thief.avatar} className={styles.thiefAvatar} />
          <h1 className={styles.stealTitle}>{t.stealsPanelTitle(thief.name)}</h1>
          <div className={styles.flyingCard} style={{ background: color }}>
            <span className={styles.flyingArtist}>{card.artist}</span>
            <span className={styles.flyingYear}>{card.year}</span>
          </div>
          <span className={styles.plusCard}>
            <span className={styles.plusCardIcon} />
            {t.revealPlusCard}
          </span>
        </div>
      )}

      <button type="button" className={styles.skip} data-testid="reveal-skip" onClick={onDone}>
        {t.hostNext}
        <Icon name="chevron-right" size={18} strokeWidth={2.5} />
      </button>
    </div>
  );
};
