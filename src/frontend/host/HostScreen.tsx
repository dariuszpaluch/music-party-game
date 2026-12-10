import { useEffect, useState, type ReactNode } from 'react';

import type { GameSettings, HostView, JoinLink, PublicPlayer } from '../../shared/game';
import { Brand } from '../shared/Brand';
import { DICTIONARY } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import { PlayerChip } from '../shared/PlayerChip';
import { useViewStream } from '../shared/useViewStream';
import { HostEnd } from './game/HostEnd';
import { HostGame } from './game/HostGame';
import styles from './HostScreen.module.css';
import { PlayersDialog } from './PlayersDialog';
import { SettingsPanel } from './SettingsPanel';

/** The host screen is in Polish: the TV is for everyone at the table. */
const t = DICTIONARY.pl;

/** Wait before the join link is asked for again after a failure (the server may still be starting). */
const RETRY_MS = 2_000;

/**
 * The address and QR code of the join page. Asked again every 2 s until it arrives.
 * @returns the link, undefined while it loads.
 */
const useJoinLink = (): JoinLink | undefined => {
  const [link, setLink] = useState<JoinLink>();
  useEffect(() => {
    let retry: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const load = (): void => {
      fetch('/api/host/join')
        .then((res) => (res.ok ? (res.json() as Promise<JoinLink>) : Promise.reject(new Error(String(res.status)))))
        .then((next) => !stopped && setLink(next))
        .catch(() => {
          if (!stopped) retry = setTimeout(load, RETRY_MS);
        });
    };
    load();
    return () => {
      stopped = true;
      clearTimeout(retry);
    };
  }, []);
  return link;
};

/**
 * The host screen on the TV: the lobby until the start, then the game.
 * @returns the screen.
 */
export const HostScreen = (): ReactNode => {
  const { view } = useViewStream<HostView>('/api/host/events');
  if (view?.phase === 'ended' && view.table && view.standings) {
    return (
      <HostEnd
        players={view.players}
        standings={view.standings}
        rounds={view.table.round}
        pending={view.table.pending}
        undo={view.undo}
        lastSong={view.table.turn.reveal?.card ?? null}
      />
    );
  }
  if (view?.table) return <HostGame view={{ ...view, table: view.table }} />;
  return <HostLobby players={view?.players ?? []} target={view?.target} settings={view?.settings} />;
};

/**
 * The lobby: the QR code to join and the players at the table, updated live, and the settings.
 * @param props - Players at the table, the saved target cards and settings (undefined until the first view).
 * @returns the lobby.
 */
const HostLobby = ({
  players,
  target,
  settings,
}: {
  players: PublicPlayer[];
  target: number | undefined;
  settings: GameSettings | undefined;
}): ReactNode => {
  const link = useJoinLink();
  const [managing, setManaging] = useState(false);

  return (
    <div className={styles.board}>
      <div className={styles.main}>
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
            <button
              type="button"
              className={styles.playersButton}
              data-testid="players-open"
              onClick={() => setManaging(true)}
            >
              <Icon name="users" size={18} />
              {t.playersButton}
            </button>
          </div>
          <ul className={styles.chips}>
            {players.map((player) => (
              <PlayerChip key={player.id} player={player} tv />
            ))}
            <li className={styles.waiting}>{t.waiting}</li>
          </ul>
        </section>
      </div>
      {/* The slider keeps the value it starts with, so it waits for the first view */}
      {target !== undefined && settings && <SettingsPanel target={target} settings={settings} />}
      {managing && <PlayersDialog players={players} table={null} onClose={() => setManaging(false)} />}
    </div>
  );
};
