import type { ReactNode } from 'react';

import type { PlayerView, Standing, TableView } from '../../shared/game';
import type { Dictionary } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import styles from './PhoneEnd.module.css';
import { PhoneTiles } from './PhoneTiles';

/**
 * The phone after the last round: "Koniec gry", my place, my cards and tokens, and who won. Built from the styles of
 * the turn screen (docs/mockups/Phone-Turn.dc.html); there is no board for it.
 * @param props - Texts, my view, the table (for the target) and the ranking.
 * @returns the card.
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
  const mine = standings.find(({ playerId }) => playerId === me.id);
  const winners = standings
    .filter(({ place }) => place === 1)
    .flatMap(({ playerId }) => players.find(({ id }) => id === playerId)?.name ?? []);
  return (
    <section className={styles.end} data-testid="phone-end">
      <div className={styles.banner}>
        <Icon name="trophy" size={44} strokeWidth={1.6} />
        <h1 className={styles.title}>{t.endPhoneTitle}</h1>
      </div>
      {mine ? (
        <>
          <p className={styles.place} data-testid="phone-end-place">
            {t.endPhonePlace(mine.place)}
          </p>
          <PhoneTiles t={t} me={me} target={table.target} />
        </>
      ) : (
        // Joined after the end: no cards in this game
        <p className={styles.lead}>{t.endPhoneWait}</p>
      )}
      <p className={styles.winners} data-testid="phone-end-winners">
        {(winners.length === 1 ? t.endPhoneWinner : t.endPhoneWinners)(winners.join(', '))}
      </p>
    </section>
  );
};
