import type { CSSProperties, ReactNode } from 'react';

import type { PlayerView, Standing, TableView } from '../../../shared/game';
import type { Dictionary } from '../../shared/i18n';
import { medalOf, type Medal } from '../../shared/medal';
import { rowsOf } from '../../shared/standingRows';
import { Avatar } from '../../ui/Avatar';
import { FloatingNotes, type NoteShape } from '../../ui/FloatingNotes';
import { Icon } from '../../ui/Icon';
import { Hero } from './Hero';
import styles from './PhoneEnd.module.css';
import { PhoneTiles } from './PhoneTiles';

const ROW_START_S = 1;
const ROW_STEP_S = 0.08;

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
                <Icon name="card" size={18} />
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
