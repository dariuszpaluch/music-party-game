import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';

import type { PublicPlayer, RevealView } from '../../../../shared/game';
import { PlayerAvatar } from '../../../shared/PlayerAvatar';
import type { RevealKind } from '../../../shared/reveal';
import { positionBounds, yearColor } from '../../../shared/timeline';
import { Avatar } from '../../../ui/Avatar';
import { Button } from '../../../ui/Button';
import { Icon } from '../../../ui/Icon';
import { NeonSign } from '../../../ui/NeonSign';
import { SongCard } from '../../../ui/SongCard';
import { useReducedMotion } from '../../../ui/useReducedMotion';
import { useTvText } from '../../tvLang';
import { CoverCredit } from './CoverCredit';
import styles from './RevealAnimation.module.css';
import { REVEAL_AT_S, REVEAL_CSS_VARS, REVEAL_SHOW_MS, REVEAL_STILL_MS } from './revealTiming';

const RAY_COLORS = ['var(--teal)', 'var(--yellow)', 'var(--pink)', 'var(--blue)', 'var(--green)', 'var(--purple)'];
const RAYS = Array.from({ length: 12 }, (_, i) => ({
  rotation: `${i * 30}deg`,
  color: RAY_COLORS[i % RAY_COLORS.length],
}));

export const RevealAnimation = ({
  kind,
  reveal,
  spotifyId,
  active,
  thief,
  positionText,
  onDone,
}: {
  kind: RevealKind;
  reveal: RevealView;
  spotifyId: string | null;
  active: PublicPlayer;
  thief: PublicPlayer | undefined;
  positionText: string;
  onDone: () => void;
}): ReactNode => {
  const t = useTvText();
  const { card, cover } = reveal;
  const hit = kind === 'hit';
  const stolen = kind === 'stolen' && thief !== undefined;
  const color = yearColor(card.year);
  const still = useReducedMotion();
  const latestOnDone = useRef(onDone);
  latestOnDone.current = onDone;
  useEffect(() => {
    const timer = setTimeout(() => latestOnDone.current(), still ? REVEAL_STILL_MS : REVEAL_SHOW_MS[kind]);

    return () => clearTimeout(timer);
  }, [kind, still]);

  return (
    <div
      className={`${styles.overlay} ${hit ? styles.good : styles.bad} ${stolen ? styles.stolen : ''} ${still ? styles.still : ''}`}
      style={REVEAL_CSS_VARS as CSSProperties}
      data-testid="reveal-animation"
      data-kind={kind}
    >
      <div className={styles.show}>
        <div className={styles.stage}>
          {hit && !still && (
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
                  <>
                    <img src={cover} alt={t.coverAlt(card.title)} className={styles.cover} />
                    <CoverCredit spotifyId={spotifyId} />
                  </>
                ) : (
                  <Icon name="disc" size={150} strokeWidth={1.2} />
                )}
              </div>
            </div>
          </div>
          <span className={hit ? styles.hitSign : styles.missSign}>
            {hit ? (
              <NeonSign lang={t.lang} tone="hit" word="hit" size={58} delay={REVEAL_AT_S.verdictSign} />
            ) : (
              <NeonSign lang={t.lang} tone="miss" word="miss" mode="broken" size={76} delay={REVEAL_AT_S.verdictSign} />
            )}
          </span>
          {stolen && (
            <span className={styles.stolenSign}>
              <NeonSign lang={t.lang} tone="steal" word="stolen" size={50} delay={REVEAL_AT_S.stealSign} />
            </span>
          )}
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
                      t.positionShort(
                        positionBounds(
                          active.timeline,
                          reveal.steals.find((steal) => steal.playerId === thief.id)?.position ?? 0,
                        ),
                      ),
                      thief.name,
                    )
                  : t.outcomeSentence[reveal.outcome](positionText)}
              </span>
            </div>
          </div>
        </div>
      </div>
      {!hit && !still && <span className={styles.flash} aria-hidden="true" />}

      {stolen && !still && (
        <div className={styles.steal} data-testid="reveal-animation-steal">
          <Avatar
            avatar={thief.avatar}
            name={thief.name}
            color={thief.color}
            size={120}
            ring="steal"
            ringGap="var(--bg)"
            className={styles.thiefAvatar}
          />
          <h1 className={styles.thiefLine}>
            <span className={styles.thiefName}>{thief.name}</span>
            <NeonSign lang={t.lang} tone="steal" word="steals" mode="tube" size={40} delay={REVEAL_AT_S.thief} />
          </h1>
          <SongCard card={card} size="lg" glow className={styles.flyingCard} />
          <span className={styles.plusCard}>
            <span className={styles.plusCardIcon} />
            {t.revealPlusCard}
          </span>
        </div>
      )}

      <Button
        variant="primary"
        iconRight="chevron-right"
        className={styles.skip}
        data-testid="reveal-skip"
        onClick={onDone}
      >
        {t.hostNext}
      </Button>
    </div>
  );
};
