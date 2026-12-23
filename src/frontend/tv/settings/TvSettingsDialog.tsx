import { useContext, useState, type ReactNode } from 'react';

import type { GameSettings, PublicPlayer, TableView } from '../../../shared/game';
import type { SongTab } from '../../../shared/songs';
import { ConfirmDialog } from '../../hostControls/ConfirmDialog';
import { PlayersDialog } from '../../hostControls/players/PlayersDialog';
import { AnswerModeSwitch } from '../../hostControls/settings/AnswerModeSwitch';
import windowStyles from '../../hostControls/settings/Settings.module.css';
import { SettingsFooter } from '../../hostControls/settings/SettingsFooter';
import { SongStartField } from '../../hostControls/settings/SongStartField';
import { TimeFields } from '../../hostControls/settings/TimeFields';
import { useSettingsChange } from '../../hostControls/settings/useSettingsChange';
import { useAction } from '../../shared/useAction';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { LangSwitch } from '../../ui/LangSwitch';
import { Modal } from '../../ui/Modal';
import { SpeakerControls } from '../SettingsPanel';
import panelStyles from '../SettingsPanel.module.css';
import { SongListScreen } from '../songs/SongListScreen';
import { tvHost } from '../tvHost';
import { TvLangContext, useTvText } from '../tvLang';
import type { useMusic } from '../useMusic';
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
} & ({ variant: 'lobby'; target: number } | { variant: 'game'; paused: boolean });

export const TvSettingsDialog = (props: TvSettingsDialogProps): ReactNode => {
  const t = useTvText();
  const { lang, setLang } = useContext(TvLangContext);
  const { settings, players, table, music, onClose } = props;
  const action = useAction();
  const { changeProblem, sendChange, change } = useSettingsChange();
  const [confirming, setConfirming] = useState(false);
  const [managing, setManaging] = useState(false);
  const [songsTab, setSongsTab] = useState<SongTab | null>(null);
  const isLobby = props.variant === 'lobby';

  const replaySong = (): void => void action.run(() => tvHost.send({ name: 'replaySong' }));

  const endGame = (): void => void action.run(() => tvHost.send({ name: 'endGame' }))?.then(() => setConfirming(false));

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
    >
      <div className={windowStyles.columns}>
        <div className={windowStyles.column}>
          {music.status?.connected && (
            <SpeakerControls
              parts={isLobby ? 'volumes' : 'all'}
              status={music.status}
              pickSpeaker={music.pickSpeaker}
              setRevealVolume={music.setRevealVolume}
              setQuietVolume={music.setQuietVolume}
            />
          )}
          <SongStartField settings={settings} change={change} />
          <AnswerModeSwitch settings={settings} change={change} />
          <PhoneHostField settings={settings} players={players} sendChange={sendChange} />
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
        <TimeFields settings={settings} change={change} />
        {isLobby && (
          <LobbySettingsColumn
            target={props.target}
            sendChange={sendChange}
            songsTab={songsTab}
            onShowUnsure={() => setSongsTab('unsure')}
          />
        )}
      </div>
      {!isLobby && music.problem && (
        <p className={panelStyles.problem} role="alert" data-testid="music-problem">
          {t.musicProblems[music.problem]}
        </p>
      )}
      <SettingsFooter
        problem={action.problem ?? changeProblem}
        closeLabel={isLobby ? t.lobbySettingsClose : t.gameSettingsClose}
        onClose={onClose}
      >
        {!isLobby && (
          <>
            <Button
              variant="secondary"
              icon="rotate-ccw"
              data-testid="replay-song"
              disabled={action.sending || props.paused}
              onClick={replaySong}
            >
              {t.replaySong}
            </Button>
            <Button variant="danger" outline icon="x" data-testid="end-game" onClick={() => setConfirming(true)}>
              {t.endGame}
            </Button>
          </>
        )}
      </SettingsFooter>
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
          busy={action.sending}
          onConfirm={endGame}
          onCancel={() => setConfirming(false)}
        />
      )}
    </Modal>
  );
};
