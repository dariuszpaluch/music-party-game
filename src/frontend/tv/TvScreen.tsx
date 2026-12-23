import { useEffect, useState, type ReactNode } from 'react';

import type { GameSettings, TvView, JoinLink, PublicPlayer } from '../../shared/game';
import { PlayersDialog } from '../hostControls/PlayersDialog';
import { useFullscreen } from '../shared/useFullscreen';
import { useViewStream } from '../shared/useViewStream';
import { Button } from '../ui/Button';
import { Logo } from '../ui/Logo';
import { TvEnd } from './game/TvEnd';
import { TvGame } from './game/TvGame';
import { Intro } from './Intro';
import { LobbyPanel } from './LobbyPanel';
import { LobbyPlayers } from './LobbyPlayers';
import { RulesScreen } from './RulesScreen';
import { useTvText } from './tvLang';
import styles from './TvScreen.module.css';
import { useCollections } from './useCollections';
import { useMusic } from './useMusic';

const JOIN_LINK_RETRY_MS = 2_000;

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
            retry = setTimeout(load, JOIN_LINK_RETRY_MS);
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

export const TvScreen = (): ReactNode => {
  const view = useViewStream<TvView>('/api/host/events');

  if (view?.phase === 'ended' && view.table && view.standings) {
    return (
      <TvEnd
        players={view.players}
        standings={view.standings}
        rounds={view.table.round}
        turnSkip={view.table.turnSkip}
        undo={view.undo}
        lastSong={view.table.turn.reveal?.card ?? null}
      />
    );
  }

  if (view?.table && view.turnId !== null) {
    return <TvGame view={{ ...view, table: view.table, turnId: view.turnId }} />;
  }

  return <TvLobby players={view?.players ?? []} target={view?.target} settings={view?.settings} />;
};

const TvLobby = ({
  players,
  target,
  settings,
}: {
  players: PublicPlayer[];
  target: number | undefined;
  settings: GameSettings | undefined;
}): ReactNode => {
  const t = useTvText();
  const link = useJoinLink();
  const music = useMusic();
  const collections = useCollections();
  const fullscreen = useFullscreen();
  const [managing, setManaging] = useState(false);
  const [guide, setGuide] = useState<'rules' | 'intro' | null>(null);

  return (
    <div className={styles.board} data-testid="tv-lobby">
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
              <h1 className={styles.title}>{t.tvJoinTitle}</h1>
              <p className={styles.lead}>{t.tvJoinLead}</p>
              {link && (
                <span className={styles.url} data-testid="join-url">
                  {link.url}
                </span>
              )}
            </div>
          </section>
          <LobbyPlayers players={players} onManage={() => setManaging(true)} />
        </div>
        {target !== undefined && settings && (
          <LobbyPanel target={target} settings={settings} music={music} collections={collections} players={players} />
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
