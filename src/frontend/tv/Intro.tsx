import { useEffect, useEffectEvent, useState, type CSSProperties, type ReactNode } from 'react';

import { DEFAULT_SETTINGS, START_TOKENS, type GameSettings } from '../../shared/game';
import type { Dictionary } from '../shared/i18n';
import { buildIntroScenes, type SceneId } from '../shared/rules';
import { yearColor } from '../shared/timeline';
import { Avatar } from '../ui/Avatar';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { Logo } from '../ui/Logo';
import { Record as LedRecord } from '../ui/Record';
import { YearFill } from '../ui/SongCard';
import { useReducedMotion } from '../ui/useReducedMotion';
import styles from './Intro.module.css';
import { useTvText } from './tvLang';

type Vars = CSSProperties & Record<`--${string}`, string | number>;

const Card = ({
  artist,
  year,
  small = false,
  glow = false,
}: {
  artist: string;
  year: number;
  small?: boolean;
  glow?: boolean;
}): ReactNode => (
  <div className={small ? `${styles.card} ${styles.cardSmall}` : styles.card}>
    <i className={styles.cardFill} aria-hidden="true">
      <YearFill year={year} radius={16} glow={glow} />
    </i>
    <span className={styles.cardArtist}>{artist}</span>
    <span className={styles.cardYear}>{year}</span>
  </div>
);

const Token = ({ size }: { size: number }): ReactNode => <LedRecord size={size} tone="gold" spin={false} />;

const EQ_COLORS = [
  'var(--purple)',
  'var(--orange)',
  'var(--pink)',
  'var(--teal)',
  'var(--yellow)',
  'var(--blue)',
  'var(--green)',
];

const PICTURES: Record<SceneId, (t: Dictionary, target: number) => ReactNode> = {
  start: () => (
    <div className={styles.start}>
      {Array.from({ length: START_TOKENS }, (_, k) => (
        <span key={k} className={styles.startToken} style={{ '--k': k } as Vars}>
          <Token size={150} />
        </span>
      ))}
      <span className={styles.plus} aria-hidden="true">
        +
      </span>
      <div className={styles.startCard}>
        <Card artist="Mr. Zoob" year={1983} />
      </div>
    </div>
  ),
  listen: () => (
    <div className={styles.listen}>
      <div className={styles.eq} aria-hidden="true">
        {EQ_COLORS.map((color, k) => (
          <span key={color} className={`${styles.eqBar} ${styles.tube}`} style={{ '--k': k, '--c': color } as Vars} />
        ))}
      </div>
      <div className={styles.mystery}>?</div>
      <div className={styles.phone} aria-hidden="true">
        <span className={styles.phonePosition} />
        <span className={styles.phoneRow} />
        <span className={styles.phoneRow} />
      </div>
    </div>
  ),
  timeline: () => (
    <div className={styles.timeline}>
      <Card artist="Maryla Rodowicz" year={1977} />
      <div className={styles.newPosition}>
        <div className={styles.drop}>
          <Card artist="Obywatel G.C." year={1988} glow />
        </div>
        <span className={styles.check}>
          <Icon name="check" size={26} strokeWidth={3.5} />
        </span>
      </div>
      <Card artist="Myslovitz" year={2003} />
    </div>
  ),
  title: (t) => (
    <div className={styles.title}>
      <Card artist="Obywatel G.C." year={1988} />
      <div className={styles.form}>
        <span className={styles.label}>{t.titleLabel}</span>
        <span className={styles.field}>
          <span className={styles.typed}>Nie pytaj o Polskę</span>
        </span>
        <span className={styles.label}>{t.artistLabel}</span>
        <span className={`${styles.field} ${styles.fieldSmall}`}>Obywatel G.C.</span>
        <div className={styles.voice}>
          <span className={styles.or}>{t.introOr}</span>
          <span className={styles.voicePill}>
            <span className={styles.mic}>
              <Icon name="mic" size={22} />
            </span>
            {t.introSayIt}
          </span>
        </div>
      </div>
      <div className={styles.tokenPop}>
        <Token size={56} />
        +1
      </div>
    </div>
  ),
  steal: (t) => (
    <div className={styles.steal}>
      <div className={styles.person}>
        <Avatar avatar="avatar-1" name="Kasia" color="var(--blue)" size={72} ring="player" />
        <span className={styles.personName}>Kasia</span>
        <Chip tone="red" size="sm">
          {t.outcome.wrong}
        </Chip>
      </div>
      <div className={styles.person}>
        <Avatar avatar="avatar-3" name="Tomek" color="var(--steal)" size={72} ring="steal" />
        <span className={styles.personName}>Tomek</span>
        <span className={styles.cost}>
          <span className={styles.tokenOut}>
            <Token size={26} />
          </span>
          {t.introTokenLost}
        </span>
      </div>
      <div className={styles.fly}>
        <Card artist="Obywatel G.C." year={1988} small glow />
      </div>
    </div>
  ),
  trade: () => (
    <div className={styles.trade}>
      {[-150, 0, 150].map((x) => (
        <span key={x} className={styles.merge} style={{ '--x': `${x}px` } as Vars}>
          <Token size={64} />
        </span>
      ))}
      <div className={styles.born}>
        <Card artist="Kayah i Bregović" year={1999} glow />
      </div>
    </div>
  ),
  win: (_t, target) => (
    <div className={styles.win}>
      <div className={styles.goldRecord}>
        <LedRecord size={130} tone="gold" note />
      </div>
      <div className={styles.fills} data-testid="intro-win-bars" style={{ '--bars': target } as Vars}>
        {Array.from({ length: target }, (_, k) => (
          <span key={k} className={`${styles.fill} ${styles.tube}`} style={{ '--k': k, '--c': yearColor(k) } as Vars} />
        ))}
      </div>
      <span className={styles.count}>{`${target} / ${target}`}</span>
    </div>
  ),
};

const SCENE_MS = 5_000;

/** `onEnd` runs once, after the last scene. `children` are the buttons under the scenes. */
export const Intro = ({
  settings = DEFAULT_SETTINGS,
  target,
  onEnd,
  children,
}: {
  settings?: GameSettings;
  target: number;
  onEnd: () => void;
  children: ReactNode;
}): ReactNode => {
  const t = useTvText();
  const scenes = buildIntroScenes(t.lang, settings.times, target);
  const reduced = useReducedMotion();
  const [current, setCurrent] = useState(0);
  const [run, setRun] = useState({ firstScene: 0, count: 0 });

  const endScene = useEffectEvent((): void => {
    if (current === scenes.length - 1) {
      onEnd();
    } else {
      setCurrent(current + 1);
    }
  });

  useEffect(() => {
    const sceneEnd = setTimeout(endScene, SCENE_MS);

    return () => clearTimeout(sceneEnd);
  }, [current, run]);

  const show = (i: number): void => {
    setCurrent(i);
    setRun(({ count }) => ({ firstScene: i, count: count + 1 }));
  };

  return (
    <div
      className={styles.intro}
      role="dialog"
      aria-label={t.introTitle}
      data-testid="intro"
      data-led="off"
      style={{ '--start': run.firstScene } as Vars}
    >
      <header className={styles.header}>
        <div className={styles.headTitle}>
          <Logo sign={false} />
          <span>{t.introTitle}</span>
        </div>
        <ol key={run.count} className={styles.steps} aria-label={t.introSteps}>
          {scenes.map((scene, i) => (
            <li key={scene.id} className={styles.dot} style={{ '--i': i } as Vars}>
              <button
                type="button"
                className={reduced && current === i ? `${styles.dotButton} ${styles.dotActive}` : styles.dotButton}
                aria-current={reduced && current === i ? 'step' : undefined}
                aria-label={t.introStep(i + 1, scene.title)}
                data-testid={`intro-step-${i}`}
                onClick={() => show(i)}
              >
                <span className={styles.bar} />
                {scene.step}
              </button>
            </li>
          ))}
        </ol>
      </header>
      <div key={run.count} className={styles.stage}>
        {scenes.map((scene, i) => (
          <section
            key={scene.id}
            className={current === i ? `${styles.scene} ${styles.shown}` : styles.scene}
            style={{ '--i': i } as Vars}
            aria-label={t.introStep(i + 1, scene.title)}
            data-testid={`intro-scene-${scene.id}`}
          >
            <div className={styles.picture} data-testid="intro-picture">
              {PICTURES[scene.id](t, target)}
            </div>
            <div className={styles.caption} data-testid="intro-caption">
              <h2 className={styles.sceneTitle}>{scene.title}</h2>
              <p className={styles.sceneText}>{scene.text}</p>
            </div>
          </section>
        ))}
      </div>
      <footer className={styles.footer}>
        <div className={styles.buttons}>{children}</div>
      </footer>
    </div>
  );
};
