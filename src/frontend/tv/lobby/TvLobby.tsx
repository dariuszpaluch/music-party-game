import { useState, type ReactNode } from 'react';

import type { GameSettings, HostDataVersions, PublicPlayer } from '../../../shared/game';
import { useCollections } from '../../hostControls/collections/useCollections';
import { useMusic } from '../../hostControls/music/useMusic';
import { PlayersDialog } from '../../hostControls/players/PlayersDialog';
import { useFullscreen } from '../../shared/useFullscreen';
import { Button } from '../../ui/Button';
import { Logo } from '../../ui/Logo';
import { RulesAnimation, RulesScreen } from '../RulesScreen';
import { useTvText } from '../tvLang';
import { LobbyPanel } from './LobbyPanel';
import { LobbyPlayers } from './LobbyPlayers';
import styles from './TvLobby.module.css';
import { useJoinLink } from './useJoinLink';

export const TvLobby = ({
  players,
  target,
  settings,
  versions,
  introId,
}: {
  players: PublicPlayer[];
  target: number | undefined;
  settings: GameSettings | undefined;
  versions: HostDataVersions | undefined;
  introId: string | null;
}): ReactNode => {
  const t = useTvText();
  const link = useJoinLink();
  const music = useMusic(versions?.music);
  const collections = useCollections(versions?.collections);
  const fullscreen = useFullscreen();
  const [openWindow, setOpenWindow] = useState<'players' | 'rules' | 'rules-animation' | null>(null);
  const shownWindow = introId === null ? openWindow : null;

  return (
    <div className={styles.board} data-testid="tv-lobby">
      <header className={styles.header}>
        <Logo />
        <div className={styles.headerEnd}>
          {settings && target !== undefined && (
            <Button variant="secondary" icon="info" data-testid="rules-open" onClick={() => setOpenWindow('rules')}>
              {t.lobbyRules}
            </Button>
          )}
          {fullscreen.supported && (
            <Button
              variant="secondary"
              icon={fullscreen.active ? 'minimize' : 'maximize'}
              aria-label={fullscreen.active ? t.fullscreenExit : t.fullscreen}
              title={fullscreen.active ? t.fullscreenExit : t.fullscreen}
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
          <LobbyPlayers players={players} onManage={() => setOpenWindow('players')} />
        </div>
        {target !== undefined && settings && (
          <LobbyPanel
            target={target}
            settings={settings}
            music={music}
            collections={collections}
            players={players}
            introId={introId}
          />
        )}
      </div>
      {shownWindow === 'rules' && settings && target !== undefined && (
        <RulesScreen
          settings={settings}
          target={target}
          onAnimation={() => setOpenWindow('rules-animation')}
          onClose={() => setOpenWindow(null)}
        />
      )}
      {shownWindow === 'rules-animation' && settings && target !== undefined && (
        <RulesAnimation settings={settings} target={target} onEnd={() => setOpenWindow('rules')} />
      )}
      {shownWindow === 'players' && (
        <PlayersDialog players={players} table={null} onClose={() => setOpenWindow(null)} />
      )}
    </div>
  );
};
