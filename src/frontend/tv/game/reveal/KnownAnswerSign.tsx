import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { NeonSign } from '../../../ui/NeonSign';
import { Record } from '../../../ui/Record';
import { Tokens } from '../../../ui/Tokens';
import { useReducedMotion } from '../../../ui/useReducedMotion';
import { useTvText } from '../../tvLang';
import styles from './KnownAnswerSign.module.css';

export const KNOWN_ANSWER_SHOW_MS = 3000;
export const TOKEN_FLIES_AT_MS = 2200;

const RECORD_PX = 44;
const SIGN_PX = 34;
const SIGN_DELAY_S = 0.3;

type Point = { x: number; y: number };
type Flight = { from: Point; to: Point };

const centerOf = (element: Element): Point => {
  const { left, top, width, height } = element.getBoundingClientRect();

  return { x: left + width / 2, y: top + height / 2 };
};

const tokensOf = (playerId: string): Element | undefined =>
  [...document.querySelectorAll<HTMLElement>('[data-testid="tv-player"]')]
    .find(({ dataset }) => dataset.playerId === playerId)
    ?.querySelector('[data-tokens]') ?? undefined;

const flightStyle = ({ from, to }: Flight): CSSProperties =>
  ({
    left: from.x - RECORD_PX / 2,
    top: from.y - RECORD_PX / 2,
    '--fly-x': `${to.x - from.x}px`,
    '--fly-y': `${to.y - from.y}px`,
    '--fly-for': `${KNOWN_ANSWER_SHOW_MS - TOKEN_FLIES_AT_MS}ms`,
  }) as CSSProperties;

/**
 * Fills its flex parent and stays lit, with `children` under its caption. With `onShown` a Token flies to the player, and `onShown` is called once,
 * after `KNOWN_ANSWER_SHOW_MS`. Without it no Token flies.
 */
export const KnownAnswerSign = ({
  playerId,
  onShown,
  children,
}: {
  playerId: string;
  onShown?: () => void;
  children?: ReactNode;
}): ReactNode => {
  const t = useTvText();
  const still = useReducedMotion();
  const token = useRef<HTMLSpanElement>(null);
  const [flight, setFlight] = useState<Flight | null>(null);
  const latestOnShown = useRef(onShown);
  latestOnShown.current = onShown;
  const isNew = onShown !== undefined;

  useEffect(() => {
    const timer = setTimeout(() => latestOnShown.current?.(), KNOWN_ANSWER_SHOW_MS);

    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (still || !isNew) {
      return;
    }

    const timer = setTimeout(() => {
      const target = tokensOf(playerId);

      if (token.current && target) {
        setFlight({ from: centerOf(token.current), to: centerOf(target) });
      }
    }, TOKEN_FLIES_AT_MS);

    return () => clearTimeout(timer);
  }, [playerId, still, isNew]);

  return (
    <div className={styles.sign} data-testid="known-answer-sign">
      <span ref={token} className={styles.token}>
        <Record size={RECORD_PX} />
      </span>
      <NeonSign lang={t.lang} tone="gold" word="knownAnswer" size={SIGN_PX} delay={SIGN_DELAY_S} />
      <div className={styles.text}>
        <span className={styles.caption}>
          {t.knownAnswerCaption} · +1
          <Tokens count={1} max={1} lang={t.lang} />
        </span>
        {children}
      </div>
      {flight &&
        isNew &&
        createPortal(
          <span className={styles.flying} style={flightStyle(flight)} data-testid="known-answer-token">
            <Record size={RECORD_PX} />
          </span>,
          document.body,
        )}
    </div>
  );
};
