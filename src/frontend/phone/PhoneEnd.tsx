import type { CSSProperties, ReactNode } from 'react';

import type { PlayerView, Standing, TableView } from '../../shared/game';
import { rowsOf, type Row } from '../host/game/endScreen';
import type { Dictionary } from '../shared/i18n';
import { medalOf, type Medal } from '../shared/medal';
import { Avatar } from '../ui/Avatar';
import { FloatingNotes, type NoteShape } from '../ui/FloatingNotes';
import { Record as LedRecord } from '../ui/Record';
import styles from './PhoneEnd.module.css';
import { PhoneTiles } from './PhoneTiles';

/** Seconds before the first letter of the title strikes on, and the step between letters. */
const LETTER_START_S = 0.55;
const LETTER_STEP_S = 0.06;
/** Seconds before the first list row slides in, and the step between rows. */
const ROW_START_S = 1;
const ROW_STEP_S = 0.08;

/** What floats on the phone of a medal place: the more, the better the place (none below 3rd). */
const NOTES: Record<Medal, { count: number; seconds: number; shapes: NoteShape[]; colors: string[] }> = {
  gold: {
    count: 18,
    seconds: 4,
    shapes: ['note', 'beam', 'disc', 'note'],
    colors: ['var(--yellow)', 'var(--neon-yellow)', 'var(--pink)', 'var(--blue)', 'var(--green)', 'var(--purple)'],
  },
  silver: {
    count: 11,
    seconds: 5,
    shapes: ['note', 'beam', 'note'],
    colors: ['var(--text)', 'var(--text-2)', 'var(--text-3)'],
  },
  bronze: { count: 6, seconds: 6, shapes: ['note'], colors: ['var(--orange)', 'var(--orange-outline)'] },
};
const NOTE_RISE_PX = 900;

/** The heading carries the accessible name. */
const Letters = ({ text }: { text: string }): ReactNode => (
  <span aria-hidden="true">
    {Array.from(text, (ch, i) => (
      <span
        key={i}
        className={styles.letter}
        style={{ '--d': `${(LETTER_START_S + i * LETTER_STEP_S + (i % 3) * 0.05).toFixed(2)}s` } as CSSProperties}
      >
        {ch}
      </span>
    ))}
  </span>
);

const heroSubOf = (t: Dictionary, place: number, medal: ReturnType<typeof medalOf>): string => {
  if (place === 1) {
    return t.endHero.winner.sub;
  }

  return medal ? t.endHero.top3.sub : t.endHero.other.sub;
};

/** The colour follows the real place, so a shared place gets the same record. */
const Hero = ({ t, player, place }: { t: Dictionary; player: Row['player']; place: number }): ReactNode => {
  const medal = medalOf(place);
  const sub = heroSubOf(t, place, medal);
  const title = place === 1 ? t.endHero.winner.title : t.endPhonePlace(place);

  return (
    <div
      className={`${styles.hero} ${styles[medal ?? 'black']}`}
      data-testid="phone-end-hero"
      data-medal={medal ?? 'none'}
    >
      <span className={styles.record}>
        <LedRecord size={104} tone={medal ?? 'black'} player={player} />
      </span>
      <div className={styles.heroText}>
        <span className={styles.tag} data-testid="phone-end-tag">
          {medal ? t.endAwards[medal] : t.endYourRecord}
        </span>
        <h1 className={styles.heroTitle} aria-label={title} data-testid="phone-end-title">
          <Letters text={title} />
        </h1>
        <span className={styles.heroSub}>{sub}</span>
      </div>
    </div>
  );
};

/** A player who joined after the end has no place. */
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
  const rows = rowsOf(players, standings);
  const mine = rows.find(({ player }) => player.id === me.id);
  const myMedal = mine ? medalOf(mine.place) : null;
  const notes = myMedal ? NOTES[myMedal] : null;

  return (
    <section className={styles.end} data-testid="phone-end" data-led>
      {/* Joined after the end: no place and no cards in this game */}
      {mine && (
        <>
          <Hero t={t} player={me} place={mine.place} />
          <PhoneTiles t={t} me={me} target={table.target} lit />
        </>
      )}

      <h2 className={styles.chart}>{t.endChart}</h2>
      <ol className={styles.list} data-testid="phone-end-list">
        {rows.map(({ player, place }, i) => {
          const isMe = player.id === me.id;
          const medal = medalOf(place);

          return (
            <li
              key={player.id}
              className={`${styles.item} ${isMe ? styles.mine : ''}`}
              style={
                {
                  '--d': `${(ROW_START_S + i * ROW_STEP_S).toFixed(2)}s`,
                  '--me': player.color,
                } as CSSProperties
              }
              data-place={place}
            >
              <span className={`${styles.chip} ${styles[medal ?? 'black']}`} data-testid="phone-end-place">
                {place}
              </span>
              <Avatar avatar={player.avatar} name={player.name} color={player.color} size={32} />
              <span className={styles.name}>{isMe ? `${player.name} (${t.endYou})` : player.name}</span>
              <span className={styles.cards}>
                {player.timeline.length}
                <span className={styles.unit}> {t.endCardUnit(player.timeline.length)}</span>
              </span>
            </li>
          );
        })}
      </ol>

      <p className={styles.wait}>{t.endPhoneWait}</p>
      {notes && <FloatingNotes {...notes} rise={NOTE_RISE_PX} fixed data-testid="phone-end-notes" />}
    </section>
  );
};
