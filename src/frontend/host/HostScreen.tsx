import { useEffect, useState, type ReactNode } from 'react';

import type { GameSettings, HostView, JoinLink, PublicPlayer } from '../../shared/game';
import { DICTIONARY } from '../shared/i18n';
import { useFullscreen } from '../shared/useFullscreen';
import { useViewStream } from '../shared/useViewStream';
import { Button } from '../ui/Button';
import { Logo } from '../ui/Logo';
import { HostEnd } from './game/HostEnd';
import { HostGame } from './game/HostGame';
import styles from './HostScreen.module.css';
import { Intro } from './Intro';
import { LobbyPanel } from './LobbyPanel';
import { LobbyPlayers } from './LobbyPlayers';
import { PlayersDialog } from './PlayersDialog';
import { RulesScreen } from './RulesScreen';
import { useDecks } from './useDecks';
import { useMusic } from './useMusic';

/** The host screen is in Polish: the TV is for everyone at the table. */
const t = DICTIONARY.pl;

/** Wait before the join link is asked for again after a failure (the server may still be starting). */
const RETRY_MS = 2_000;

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
          if (!stopped) {
            retry = setTimeout(load, RETRY_MS);
          }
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

  if (view?.table) {
    return <HostGame view={{ ...view, table: view.table }} />;
  }

  return <HostLobby players={view?.players ?? []} target={view?.target} settings={view?.settings} />;
};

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
  const music = useMusic();
  const decks = useDecks();
  const fullscreen = useFullscreen();
  const [managing, setManaging] = useState(false);
  const [guide, setGuide] = useState<'rules' | 'intro' | null>(null);

  return (
    <div className={styles.board} data-testid="host-lobby">
      <header className={styles.header}>
        <Logo />
        <div className={styles.headerEnd}>
          {settings && target !== undefined && (
            <Button variant="secondary" icon="info" data-testid="rules-open" onClick={() => setGuide('rules')}>
              {t.lobbyRules}
            </Button>
          )}
          {fullscreen.supported && (
            <Button
              variant="secondary"
              icon={fullscreen.active ? 'minimize' : 'maximize'}
              pressed={fullscreen.active}
              data-testid="fullscreen-toggle"
              onClick={fullscreen.toggle}
            >
              {t.fullscreen}
            </Button>
          )}
        </div>
      </header>
      <div className={styles.body}>
        <div className={styles.main}>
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
          <LobbyPlayers players={players} onManage={() => setManaging(true)} />
        </div>
        {/* The slider keeps the value it starts with, so it waits for the first view */}
        {target !== undefined && settings && (
          <LobbyPanel target={target} settings={settings} music={music} decks={decks} players={players} />
        )}
      </div>
      {guide === 'rules' && settings && target !== undefined && (
        <RulesScreen
          settings={settings}
          target={target}
          onAnimation={() => setGuide('intro')}
          onClose={() => setGuide(null)}
        />
      )}
      {guide === 'intro' && settings && target !== undefined && (
        <Intro settings={settings} target={target} onClose={() => setGuide('rules')} />
      )}
      {managing && <PlayersDialog players={players} table={null} onClose={() => setManaging(false)} />}
    </div>
  );
};
