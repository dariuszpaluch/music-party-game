import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';

import { DEFAULT_SETTINGS, type GameSettings } from '../../shared/game';
import { DICTIONARY } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import { PlayerAvatar } from '../shared/PlayerAvatar';
import { buildIntroScenes, type SceneId } from '../shared/rules';
import { yearColor } from '../shared/timeline';
import styles from './Intro.module.css';

const t = DICTIONARY.pl;

/** CSS custom property that sets the index, the key or the offset of an animated part. */
type Vars = CSSProperties & Record<`--${string}`, string | number>;

/**
 * Tells whether the screen asks for no motion. Then the intro shows one still scene at a time.
 * @returns true under `prefers-reduced-motion: reduce`.
 */
const useReducedMotion = (): boolean => {
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = (): void => setReduced(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return reduced;
};

/**
 * A year card of the animation.
 * @param props - Artist and year; `small` for the card that flies in the steal scene.
 * @returns the card.
 */
const Card = ({ artist, year, small = false }: { artist: string; year: number; small?: boolean }): ReactNode => (
  <div className={small ? `${styles.card} ${styles.cardSmall}` : styles.card} style={{ background: yearColor(year) }}>
    <span className={styles.cardArtist}>{artist}</span>
    <span className={styles.cardYear}>{year}</span>
  </div>
);

/** The coin of a token. */
const Coin = ({ className }: { className?: string }): ReactNode => (
  <span className={className ? `${styles.coin} ${className}` : styles.coin} />
);

const EQ_COLORS = ['#B992FF', '#FFA43A', '#FF6B9E', '#3DDBB0', '#FFE15A', '#4FC3F7', '#B8F15A'];
const WIN_COLORS = [...Array(10).keys()].map((year) => yearColor(year));

/** The picture of each scene. Its animation delays come from `--i`, which the scene section sets. */
const PICTURES: Record<SceneId, () => ReactNode> = {
  listen: () => (
    <div className={styles.listen}>
      <div className={styles.eq} aria-hidden="true">
        {EQ_COLORS.map((color, k) => (
          <span key={color} className={styles.eqBar} style={{ '--k': k, background: color } as Vars} />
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
          <Card artist="Obywatel G.C." year={1988} />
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
        <Coin className={styles.coinBig} />
        +1
      </div>
    </div>
  ),
  steal: () => (
    <div className={styles.steal}>
      <div className={styles.person}>
        <PlayerAvatar avatar="kasia" className={styles.avatar} />
        <span className={styles.personName}>Kasia</span>
        <span className={styles.badGap}>zła luka</span>
      </div>
      <div className={styles.person}>
        <PlayerAvatar avatar="tomek" className={`${styles.avatar} ${styles.thief}`} />
        <span className={styles.personName}>Tomek</span>
        <span className={styles.cost}>
          <span className={styles.coinOut}>
            <Coin />
          </span>
          −1 żeton
        </span>
      </div>
      <div className={styles.fly}>
        <Card artist="Obywatel G.C." year={1988} small />
      </div>
    </div>
  ),
  trade: () => (
    <div className={styles.trade}>
      {[-150, 0, 150].map((x) => (
        <span key={x} className={styles.merge} style={{ '--x': `${x}px` } as Vars}>
          <Coin className={styles.coinLarge} />
        </span>
      ))}
      <div className={styles.born}>
        <Card artist="Kayah i Bregović" year={1999} />
      </div>
    </div>
  ),
  win: () => (
    <div className={styles.win}>
      <svg className={styles.crown} width="110" height="82" viewBox="0 0 40 30" aria-hidden="true">
        <path
          d="M3 26 6 8l9 9 5-13 5 13 9-9 3 18Z"
          fill="#FFD23F"
          stroke="#0E0F1A"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </svg>
      <div className={styles.fills}>
        {WIN_COLORS.map((color, k) => (
          <span key={color} className={styles.fill} style={{ '--k': k, background: color } as Vars} />
        ))}
      </div>
      <span className={styles.count}>10 / 10</span>
    </div>
  ),
};

/**
 * The animated intro on the TV: 6 scenes of 5 s in a loop, with "Pomiń" and "Zaczynamy". Under reduced motion the
 * scenes stand still and the steps above switch them.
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
  return (
    <div className={styles.intro} role="dialog" aria-label={t.introTitle} data-testid="intro">
      <header className={styles.header}>
        <div className={styles.headTitle}>
          <Icon name="disc" size={32} />
          <span>{t.introTitle}</span>
        </div>
        <ol className={styles.steps} aria-label={t.introSteps}>
          {scenes.map((scene, i) => (
            <li key={scene.id} className={styles.dot} style={{ '--i': i } as Vars}>
              {reduced ? (
                <button
                  type="button"
                  className={current === i ? `${styles.dotButton} ${styles.dotActive}` : styles.dotButton}
                  aria-current={current === i ? 'step' : undefined}
                  data-testid={`intro-step-${i}`}
                  onClick={() => setCurrent(i)}
                >
                  <span className={styles.bar} />
                  {scene.step}
                </button>
              ) : (
                <>
                  <span className={styles.bar} />
                  {scene.step}
                </>
              )}
            </li>
          ))}
        </ol>
      </header>
      <div className={styles.stage}>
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
          <button type="button" className={styles.skip} data-testid="intro-skip" onClick={onClose}>
            {t.introSkip}
          </button>
          <button type="button" className={styles.go} data-testid="intro-go" onClick={onClose}>
            {t.introGo}
            <Icon name="chevron-right" size={18} strokeWidth={2.5} />
          </button>
        </div>
      </footer>
    </div>
  );
};
