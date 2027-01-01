import { useState, type ReactNode } from 'react';

import type { GameSettings, PublicPlayer } from '../../../shared/game';
import { CollectionPicker } from '../../hostControls/collections/CollectionPicker';
import type { useCollections } from '../../hostControls/collections/useCollections';
import { SpeakerControls } from '../../hostControls/music/SpeakerControls';
import type { useMusic } from '../../hostControls/music/useMusic';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { TvSettingsDialog } from '../settings/TvSettingsDialog';
import panelStyles from '../SettingsPanel.module.css';
import { SongListScreen } from '../songs/SongListScreen';
import { openSpotifyLogin, takeLoginProblem } from '../spotifyLogin';
import { useTvText } from '../tvLang';
import styles from './LobbyPanel.module.css';
import { StartButton } from './StartButton';
import { startMissing } from './startMissing';

export const LobbyPanel = ({
  target,
  settings,
  music,
  collections,
  players,
  introId,
}: {
  target: number;
  settings: GameSettings;
  music: ReturnType<typeof useMusic>;
  collections: ReturnType<typeof useCollections>;
  players: PublicPlayer[];
  introId: string | null;
}): ReactNode => {
  const t = useTvText();
  const { status, problem, pickSpeaker, setRevealVolume, setQuietVolume, test } = music;
  const [loginProblem] = useState(takeLoginProblem);
  const [openDialog, setDialog] = useState<'settings' | 'songs' | null>(null);
  const [testing, setTesting] = useState(false);
  const dialog = introId === null ? openDialog : null;
  const connected = status?.connected;
  const isSpotifyNeeded = collections.status?.isSpotifyNeeded;
  const shownProblem = isSpotifyNeeded === false ? music.actionProblem : problem;

  const openSettings = (): void => {
    music.refresh();
    setDialog('settings');
  };

  // The Song list, also the one in the settings, can change the counts and the years of the tiles
  const closeDialog = (): void => {
    setDialog(null);
    void collections.load();
  };

  const missing = startMissing({
    isSpotifyNeeded,
    spotifyConnected: connected,
    speakerPicked: status?.speaker != null,
    collectionsPicked: collections.status?.picked.length,
    deckSize: collections.status?.deckSize,
    players: players.length,
  });

  return (
    <aside className={styles.panel} aria-labelledby="settings-title" data-testid="settings">
      <div className={styles.head}>
        <h2 id="settings-title" className={styles.title}>
          {t.lobbyPickTitle}
        </h2>
        {connected && (
          <>
            <span className={styles.connected} data-testid="spotify-state">
              <span className={styles.dot} />
              {status.fake ? t.spotifyFake : t.spotifyShort}
            </span>
            <Button
              variant="secondary"
              icon="volume-2"
              aria-label={t.speakerTestLabel}
              title={t.speakerTestLabel}
              data-testid="speaker-test"
              disabled={testing}
              onClick={() => {
                setTesting(true);
                test().finally(() => setTesting(false));
              }}
            />
          </>
        )}
      </div>
      {isSpotifyNeeded && status && !connected && (
        <div className={styles.alert} role="alert" data-testid="spotify-alert">
          <Icon name="triangle-alert" size={22} />
          <span className={styles.alertText}>
            <b>{t.spotifyAlertTitle}</b> {t.spotifyAlertLead}
          </span>
          <Button variant="warning" data-testid="spotify-connect" onClick={openSpotifyLogin}>
            {problem === 'token-invalid' ? t.spotifyAlertAgain : t.spotifyAlertButton}
          </Button>
        </div>
      )}
      {status && connected && (
        <SpeakerControls
          status={status}
          parts="picker"
          pickSpeaker={pickSpeaker}
          setRevealVolume={setRevealVolume}
          setQuietVolume={setQuietVolume}
        />
      )}
      {loginProblem && (
        <p className={panelStyles.problem} role="alert" data-testid="login-problem">
          {t.loginProblems[loginProblem]}
        </p>
      )}
      {shownProblem && shownProblem !== 'not-connected' && (
        <p className={panelStyles.problem} role="alert" data-testid="music-problem">
          {t.musicProblems[shownProblem]}
        </p>
      )}
      <div className={styles.scroll}>
        <CollectionPicker collections={collections}>
          <Button
            variant="tonal"
            iconRight="chevron-right"
            data-testid="songs-open-lobby"
            onClick={() => setDialog('songs')}
          >
            {t.songsLink}
          </Button>
        </CollectionPicker>
      </div>
      <StartButton missing={missing} target={target} settings={settings} introId={introId} onSettings={openSettings} />
      {dialog === 'settings' && (
        <TvSettingsDialog
          variant="lobby"
          settings={settings}
          target={target}
          music={music}
          players={players}
          table={null}
          onClose={closeDialog}
        />
      )}
      {dialog === 'songs' && <SongListScreen onClose={closeDialog} />}
    </aside>
  );
};
