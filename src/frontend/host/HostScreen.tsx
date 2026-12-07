import { useEffect, useState, type ReactNode } from 'react';
import type { HostView, JoinLink } from '../../shared/game';
import { Brand } from '../shared/Brand';
import { DICTIONARY } from '../shared/i18n';
import { PlayerChip } from '../shared/PlayerChip';
import { useViewStream } from '../shared/useViewStream';
import styles from './HostScreen.module.css';

/** The host screen is in Polish: the TV is for everyone at the table. */
const t = DICTIONARY.pl;

/**
 * The address and QR code of the join page, loaded once.
 * @returns the link, undefined while it loads.
 */
const useJoinLink = (): JoinLink | undefined => {
  const [link, setLink] = useState<JoinLink>();
  useEffect(() => {
    fetch('/api/host/join')
      .then((res) => (res.ok ? (res.json() as Promise<JoinLink>) : undefined))
      .then(setLink)
      .catch(() => undefined);
  }, []);
  return link;
};

/**
 * The host screen on the TV. Lobby: the QR code to join and the players at the table, updated live.
 * @returns the screen.
 */
export const HostScreen = (): ReactNode => {
  const { view } = useViewStream<HostView>('/api/host/events');
  const link = useJoinLink();
  const players = view?.players ?? [];

  return (
    <div className={styles.board}>
      <Brand tv />
      <section className={styles.joinCard}>
        <div className={styles.qr}>
          {link && (
            <img
              src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(link.qrSvg)}`}
              alt={t.qrAlt}
              data-testid="join-qr"
            />
          )}
        </div>
        <div className={styles.joinText}>
          <h1 className={styles.title}>{t.hostJoinTitle}</h1>
          <p className={styles.lead}>{t.hostJoinLead}</p>
          {link && (
            <span className={styles.url} data-testid="join-url">
              {link.url}
            </span>
          )}
        </div>
      </section>
      <section className={styles.table} aria-labelledby="table-title">
        <div className={styles.tableHead}>
          <h2 id="table-title" className={styles.tableTitle}>
            {t.atTable}
          </h2>
          <span className={styles.count} data-testid="player-count">
            {t.playersWaiting(players.length)}
          </span>
        </div>
        <ul className={styles.chips}>
          {players.map((player) => (
            <PlayerChip key={player.id} player={player} tv />
          ))}
          <li className={styles.waiting}>{t.waiting}</li>
        </ul>
      </section>
    </div>
  );
};
