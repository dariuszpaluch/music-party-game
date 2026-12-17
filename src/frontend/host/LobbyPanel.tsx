import { useState, type ReactNode } from 'react';

import type { GameSettings, PublicPlayer } from '../../shared/game';
import { LOGIN_PARAM, LOGIN_PROBLEMS, type LoginProblem } from '../../shared/music';
import { DICTIONARY } from '../shared/i18n';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { DeckPicker } from './DeckPicker';
import styles from './LobbyPanel.module.css';
import { SettingsDialog } from './SettingsDialog';
import { SpeakerControls } from './SettingsPanel';
import panelStyles from './SettingsPanel.module.css';
import { SongsScreen } from './SongsScreen';
import { StartButton } from './StartButton';
import { startMissing } from './startMissing';
import type { useDecks } from './useDecks';
import type { useMusic } from './useMusic';

const t = DICTIONARY.pl;

/** One-shot `?spotify=<reason>` from the login callback. It is removed from the address, so a reload does not show it again. */
const takeLoginProblem = (): LoginProblem | undefined => {
  const url = new URL(window.location.href);
  const reason = LOGIN_PROBLEMS.find((code) => code === url.searchParams.get(LOGIN_PARAM));

  if (!url.searchParams.has(LOGIN_PARAM)) {
    return undefined;
  }

  url.searchParams.delete(LOGIN_PARAM);
  window.history.replaceState(null, '', url);

  return reason;
};

export const LobbyPanel = ({
  target,
  settings,
  music,
  decks,
  players,
}: {
  target: number;
  settings: GameSettings;
  music: ReturnType<typeof useMusic>;
  decks: ReturnType<typeof useDecks>;
  players: PublicPlayer[];
}): ReactNode => {
  const { status, problem, pickSpeaker, setVolume, setGuessVolume, test } = music;
  const [loginProblem] = useState(takeLoginProblem);
  const [dialog, setDialog] = useState<'settings' | 'songs' | null>(null);
  const [testing, setTesting] = useState(false);
  const connected = status?.connected;
  const missing = startMissing({
    spotifyConnected: connected,
    speakerPicked: status?.speaker != null,
    decksPicked: decks.status?.picked.length,
    deckSize: decks.status?.deckSize,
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
              {status?.fake ? t.spotifyFake : t.spotifyShort}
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
      {status && !connected && (
        <div className={styles.alert} role="alert" data-testid="spotify-alert">
          <Icon name="triangle-alert" size={22} />
          <span className={styles.alertText}>
            <b>{t.spotifyAlertTitle}</b> {t.spotifyAlertLead}
          </span>
          <Button
            variant="warning"
            data-testid="spotify-connect"
            onClick={() => window.location.assign('/api/host/spotify/login')}
          >
            {problem === 'token-invalid' ? t.spotifyAlertAgain : t.spotifyAlertButton}
          </Button>
        </div>
      )}
      {status && connected && (
        <SpeakerControls
          status={status}
          parts="picker"
          pickSpeaker={pickSpeaker}
          setVolume={setVolume}
          setGuessVolume={setGuessVolume}
        />
      )}
      {loginProblem && (
        <p className={panelStyles.problem} role="alert" data-testid="login-problem">
          {t.loginProblems[loginProblem]}
        </p>
      )}
      {problem && problem !== 'not-connected' && (
        // "Not connected" is the red alert above, not a second message
        <p className={panelStyles.problem} role="alert" data-testid="music-problem">
          {t.musicProblems[problem]}
        </p>
      )}
      <div className={styles.scroll}>
        <DeckPicker decks={decks} onSongs={() => setDialog('songs')} />
      </div>
      <StartButton missing={missing} target={target} settings={settings} onSettings={() => setDialog('settings')} />
      {dialog === 'settings' && (
        <SettingsDialog
          variant="lobby"
          settings={settings}
          target={target}
          music={music}
          players={players}
          table={null}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'songs' && <SongsScreen canPreview onClose={() => setDialog(null)} />}
    </aside>
  );
};
