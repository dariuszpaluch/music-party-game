import { useContext, useState, type ReactNode } from 'react';

import type { GameSettings, PublicPlayer, TableView } from '../../../shared/game';
import { isLoginLost } from '../../../shared/music';
import type { SongTab } from '../../../shared/songs';
import { ConfirmDialog } from '../../hostControls/ConfirmDialog';
import { PlayersDialog } from '../../hostControls/players/PlayersDialog';
import { AnswerModeSwitch } from '../../hostControls/settings/AnswerModeSwitch';
import windowStyles from '../../hostControls/settings/Settings.module.css';
import { SettingsFooter } from '../../hostControls/settings/SettingsFooter';
import { SongStartField } from '../../hostControls/settings/SongStartField';
import { TimeFields } from '../../hostControls/settings/TimeFields';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { LangSwitch } from '../../ui/LangSwitch';
import { Modal } from '../../ui/Modal';
import { SpeakerControls } from '../SettingsPanel';
import panelStyles from '../SettingsPanel.module.css';
import { SongListScreen } from '../songs/SongListScreen';
import { TvLangContext, useTvText } from '../tvLang';
import type { useMusic } from '../useMusic';
import { useTvHostActions } from '../useTvHostActions';
import { LobbySettingsColumn } from './LobbySettingsColumn';
import { PhoneHostField } from './PhoneHostField';
import { SongsLink } from './SongsLink';
import styles from './TvSettingsDialog.module.css';

type TvSettingsDialogProps = {
  settings: GameSettings;
  players: PublicPlayer[];
  table: TableView | null;
  music: ReturnType<typeof useMusic>;
  onClose: () => void;
} & (
  | { variant: 'lobby'; target: number }
  | { variant: 'game'; /** The running Turn needs a new Spotify login. */ isLoginNeeded: boolean }
);

export const TvSettingsDialog = (props: TvSettingsDialogProps): ReactNode => {
  const t = useTvText();
  const { lang, setLang } = useContext(TvLangContext);
  const { settings, players, table, music, onClose } = props;
  const { actions, can, sending, problem } = useTvHostActions();
  const { changeSettings, changeTarget } = actions;
  const [confirming, setConfirming] = useState(false);
  const [managing, setManaging] = useState(false);
  const [songsTab, setSongsTab] = useState<SongTab | null>(null);
  const isLobby = props.variant === 'lobby';
  const isAboutLogin = music.problem !== null && isLoginLost(music.problem);
  const shouldShowLoginProblem = !music.status?.canPlaySongFiles || (props.variant === 'game' && props.isLoginNeeded);

  const endGame = (): void =>
    void actions.endGame().then((result) => {
      if (result !== 'busy') {
        setConfirming(false);
      }
    });

  return (
    <Modal
      title={t.settings}
      onClose={onClose}
      testId={isLobby ? 'lobby-settings' : 'game-settings'}
      className={isLobby ? windowStyles.lobbyDialog : windowStyles.gameDialog}
      titleExtra={
        <>
          {isLobby && <Chip>{t.lobbySettingsBadge}</Chip>}
          <LangSwitch lang={lang} onChange={setLang} className={styles.langSwitch} />
        </>
      }
      footer={
        <>
          {!isLobby && music.problem && (shouldShowLoginProblem || !isAboutLogin) && (
            <p className={panelStyles.problem} role="alert" data-testid="music-problem">
              {t.musicProblems[music.problem]}
            </p>
          )}
          <SettingsFooter
            problem={problem}
            closeLabel={isLobby ? t.lobbySettingsClose : t.gameSettingsClose}
            onClose={onClose}
          >
            {!isLobby && (
              <>
                <Button
                  variant="secondary"
                  icon="rotate-ccw"
                  data-testid="replay-song"
                  disabled={sending || !can.replaySong}
                  onClick={() => void actions.replaySong()}
                >
                  {t.replaySong}
                </Button>
                <Button variant="danger" outline icon="x" data-testid="end-game" onClick={() => setConfirming(true)}>
                  {t.endGame}
                </Button>
              </>
            )}
          </SettingsFooter>
        </>
      }
    >
      <div className={windowStyles.columns}>
        <div className={windowStyles.column}>
          {music.status && (
            <SpeakerControls
              parts={isLobby || !music.status.connected ? 'volumes' : 'all'}
              status={music.status}
              pickSpeaker={music.pickSpeaker}
              setRevealVolume={music.setRevealVolume}
              setQuietVolume={music.setQuietVolume}
            />
          )}
          <SongStartField settings={settings} changeSettings={changeSettings} />
          <AnswerModeSwitch settings={settings} changeSettings={changeSettings} />
          <PhoneHostField settings={settings} players={players} changeSettings={changeSettings} />
          <Button
            variant="tonal"
            size="lg"
            icon="users"
            meta={t.playersMeta(players.length)}
            iconRight="chevron-right"
            full
            data-testid="settings-players"
            onClick={() => setManaging(true)}
          >
            {t.playersButton}
          </Button>
          <SongsLink listOpen={songsTab !== null} onOpen={() => setSongsTab('all')} />
        </div>
        <TimeFields settings={settings} changeSettings={changeSettings} />
        {isLobby && (
          <LobbySettingsColumn
            target={props.target}
            changeTarget={changeTarget}
            songsTab={songsTab}
            onShowUnsure={() => setSongsTab('unsure')}
          />
        )}
      </div>
      {songsTab && (
        <SongListScreen
          canPreview={isLobby}
          initialTab={songsTab}
          initialCollection={songsTab === 'unsure' ? 'all' : undefined}
          onClose={() => setSongsTab(null)}
        />
      )}
      {managing && <PlayersDialog players={players} table={table} onClose={() => setManaging(false)} />}
      {confirming && (
        <ConfirmDialog
          title={t.confirmEndGame}
          lead={t.confirmEndGameLead}
          busy={sending}
          onConfirm={endGame}
          onCancel={() => setConfirming(false)}
        />
      )}
    </Modal>
  );
};
