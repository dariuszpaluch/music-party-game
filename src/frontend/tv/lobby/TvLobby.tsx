import { useState, type ReactNode } from 'react';

import type { GameSettings, HostDataVersions, PublicPlayer } from '../../../shared/game';
import { PlayersDialog } from '../../hostControls/players/PlayersDialog';
import { useFullscreen } from '../../shared/useFullscreen';
import { Button } from '../../ui/Button';
import { Logo } from '../../ui/Logo';
import { Intro } from '../Intro';
import { RulesScreen } from '../RulesScreen';
import { useTvText } from '../tvLang';
import { useMusic } from '../useMusic';
import { LobbyPanel } from './LobbyPanel';
import { LobbyPlayers } from './LobbyPlayers';
import styles from './TvLobby.module.css';
import { useCollections } from './useCollections';
import { useJoinLink } from './useJoinLink';

export const TvLobby = ({
  players,
  target,
  settings,
  versions,
}: {
  players: PublicPlayer[];
  target: number | undefined;
  settings: GameSettings | undefined;
  versions: HostDataVersions | undefined;
}): ReactNode => {
  const t = useTvText();
  const link = useJoinLink();
  const music = useMusic(versions?.music);
  const collections = useCollections(versions?.collections);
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
