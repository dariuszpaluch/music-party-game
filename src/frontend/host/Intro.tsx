import { useState, type CSSProperties, type ReactNode } from 'react';

import { DEFAULT_SETTINGS, type GameSettings } from '../../shared/game';
import { DICTIONARY } from '../shared/i18n';
import { buildIntroScenes, type SceneId } from '../shared/rules';
import { yearColor } from '../shared/timeline';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { Logo } from '../ui/Logo';
import { Record as LedRecord } from '../ui/Record';
import { YearFill } from '../ui/SongCard';
import { useReducedMotion } from '../ui/useReducedMotion';
import styles from './Intro.module.css';

const t = DICTIONARY.pl;

/** CSS custom property that sets the index, the key or the offset of an animated part. */
type Vars = CSSProperties & Record<`--${string}`, string | number>;

/**
 * A year card of the animation: a card on the colour of its year.
 * @param props - Artist and year; `small` for the card that flies in the steal scene; `glow` for a card that was just placed.
 * @returns the card.
 */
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

/** The token of the animation: a still LED record in gold. */
const Token = ({ size }: { size: number }): ReactNode => <LedRecord size={size} tone="gold" spin={false} />;

/** The seven tubes of the equalizer, in the colours of the design. */
const EQ_COLORS = [
  'var(--purple)',
  'var(--orange)',
  'var(--pink)',
  'var(--teal)',
  'var(--yellow)',
  'var(--blue)',
  'var(--green)',
];
const WIN_COLORS = [...Array(10).keys()].map((year) => yearColor(year));

/** The picture of each scene. Its animation delays come from `--i`, which the scene section sets. */
const PICTURES: Record<SceneId, () => ReactNode> = {
  listen: () => (
    <div className={styles.listen}>
      <div className={styles.eq} aria-hidden="true">
        {EQ_COLORS.map((color, k) => (
          <span key={color} className={`${styles.eqBar} ${styles.tube}`} style={{ '--k': k, '--c': color } as Vars} />
        ))}
      </div>
      <div className={styles.mystery}>?</div>
      <div className={styles.phone} aria-hidden="true">
        <span className={styles.phoneGap} />
        <span className={styles.phoneRow} />
        <span className={styles.phoneRow} />
      </div>
    </div>
  ),
  timeline: () => (
    <div className={styles.timeline}>
      <Card artist="Maryla Rodowicz" year={1977} />
      <div className={styles.slotGap}>
        <div className={styles.slot}>
          <Card artist="Obywatel G.C." year={1988} glow />
        </div>
        <span className={styles.check}>
          <Icon name="check" size={26} strokeWidth={3.5} />
        </span>
      </div>
      <Card artist="Myslovitz" year={2003} />
    </div>
  ),
  title: () => (
    <div className={styles.title}>
      <Card artist="Obywatel G.C." year={1988} />
      <div className={styles.form}>
        <span className={styles.label}>Tytuł</span>
        <span className={styles.field}>
          <span className={styles.typed}>Nie pytaj o Polskę</span>
        </span>
        <span className={styles.label}>Wykonawca</span>
        <span className={`${styles.field} ${styles.fieldSmall}`}>Obywatel G.C.</span>
        <div className={styles.voice}>
          <span className={styles.or}>albo</span>
          <span className={styles.voicePill}>
            <span className={styles.mic}>
              <Icon name="mic" size={22} />
            </span>
            powiedz na głos
          </span>
        </div>
      </div>
      <div className={styles.coinPop}>
        <Token size={56} />
        +1
      </div>
    </div>
  ),
  steal: () => (
    <div className={styles.steal}>
      <div className={styles.person}>
        <Avatar avatar="kasia" name="Kasia" color="var(--blue)" size={72} ring="player" />
        <span className={styles.personName}>Kasia</span>
        <Chip tone="red" size="sm">
          zła luka
        </Chip>
      </div>
      <div className={styles.person}>
        <Avatar avatar="tomek" name="Tomek" color="var(--steal)" size={72} ring="steal" />
        <span className={styles.personName}>Tomek</span>
        <span className={styles.cost}>
          <span className={styles.coinOut}>
            <Token size={26} />
          </span>
          −1 żeton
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
  win: () => (
    <div className={styles.win}>
      <div className={styles.goldRecord}>
        <LedRecord size={130} tone="gold" note />
      </div>
      <div className={styles.fills}>
        {WIN_COLORS.map((color, k) => (
          <span key={color} className={`${styles.fill} ${styles.tube}`} style={{ '--k': k, '--c': color } as Vars} />
        ))}
      </div>
      <span className={styles.count}>10 / 10</span>
    </div>
  ),
};

/**
 * The animated intro on the TV: 6 scenes of 5 s in a loop, with "Pomiń" and "Zaczynamy". A click on a step above
 * shows its scene and the loop runs on from there. Under reduced motion the scenes stand still and only the steps
 * switch them.
 * @param props - The game settings (the times in the texts; the defaults before the first view), the target cards and
 * what "Pomiń" and "Zaczynamy" do (both close the intro).
 * @returns the full-screen intro.
 */
export const Intro = ({
  settings = DEFAULT_SETTINGS,
  target,
  onClose,
}: {
  settings?: GameSettings;
  target: number;
  onClose: () => void;
}): ReactNode => {
  const scenes = buildIntroScenes('pl', settings.times, target);
  const reduced = useReducedMotion();
  const [current, setCurrent] = useState(0);
  // The scene the loop started from: a new value restarts the animations (the keys below) from that scene
  const [start, setStart] = useState(0);
  const show = (i: number): void => {
    setCurrent(i);
    setStart(i);
  };
  return (
    <div
      className={styles.intro}
      role="dialog"
      aria-label={t.introTitle}
      data-testid="intro"
      data-led="off"
      style={{ '--start': start } as Vars}
    >
      <header className={styles.header}>
        <div className={styles.headTitle}>
          <Logo sign={false} />
          <span>{t.introTitle}</span>
        </div>
        <ol key={start} className={styles.steps} aria-label={t.introSteps}>
          {scenes.map((scene, i) => (
            <li key={scene.id} className={styles.dot} style={{ '--i': i } as Vars}>
              <button
                type="button"
                // With motion the bars fill by themselves; only the still intro marks the shown step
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
      <div key={start} className={styles.stage}>
        {scenes.map((scene, i) => (
          <section
            key={scene.id}
            className={current === i ? `${styles.scene} ${styles.shown}` : styles.scene}
            style={{ '--i': i } as Vars}
            aria-label={t.introStep(i + 1, scene.title)}
            data-testid={`intro-scene-${scene.id}`}
          >
            <div className={styles.picture}>{PICTURES[scene.id]()}</div>
            <div className={styles.caption}>
              <h2 className={styles.sceneTitle}>{scene.title}</h2>
              <p className={styles.sceneText}>{scene.text}</p>
            </div>
          </section>
        ))}
      </div>
      <footer className={styles.footer}>
        <span className={styles.note}>{t.introNote}</span>
        <div className={styles.buttons}>
          <Button variant="secondary" data-testid="intro-skip" onClick={onClose}>
            {t.introSkip}
          </Button>
          <Button variant="primary" iconRight="chevron-right" data-testid="intro-go" onClick={onClose}>
            {t.introGo}
          </Button>
        </div>
      </footer>
    </div>
  );
};
