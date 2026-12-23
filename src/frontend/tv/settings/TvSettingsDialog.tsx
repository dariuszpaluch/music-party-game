import { useContext, useEffect, useState, type ReactNode } from 'react';

import { MAX_TARGET, MIN_TARGET, type GameSettings, type PublicPlayer, type TableView } from '../../../shared/game';
import type { SongTab } from '../../../shared/songs';
import { ConfirmDialog } from '../../hostControls/ConfirmDialog';
import { PlayersDialog } from '../../hostControls/players/PlayersDialog';
import { SettingsDialog, type SendChange } from '../../hostControls/settings/SettingsDialog';
import windowStyles from '../../hostControls/settings/SettingsDialog.module.css';
import { readJson } from '../../shared/readJson';
import { useAction } from '../../shared/useAction';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Icon } from '../../ui/Icon';
import { InfoHint } from '../../ui/InfoHint';
import { LangSwitch } from '../../ui/LangSwitch';
import { RangeControl } from '../../ui/RangeControl';
import { Select } from '../../ui/Select';
import { SpeakerControls } from '../SettingsPanel';
import panelStyles from '../SettingsPanel.module.css';
import { SongListScreen } from '../songs/SongListScreen';
import { tvHost } from '../tvHost';
import { TvLangContext, useTvText } from '../tvLang';
import type { useMusic } from '../useMusic';
import styles from './TvSettingsDialog.module.css';
import { YearsPanel } from './YearsPanel';

const PhoneHostField = ({
  settings,
  players,
  sendChange,
}: {
  settings: GameSettings;
  players: PublicPlayer[];
  sendChange: SendChange;
}): ReactNode => {
  const t = useTvText();

  return (
    <div className={windowStyles.group}>
      <Select
        label={t.phoneHostLabel}
        className={panelStyles.fill}
        value={settings.phoneHost ?? ''}
        data-testid="phone-host"
        onChange={({ target }) => sendChange(() => tvHost.send({ name: 'settings', phoneHost: target.value || null }))}
      >
        <option value="">{t.phoneHostNobody}</option>
        {players
          .filter(({ phone }) => phone)
          .map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
      </Select>
      <span className={windowStyles.hint}>{t.phoneHostHint}</span>
    </div>
  );
};

const SongsLink = ({ listOpen, onOpen }: { listOpen: boolean; onOpen: () => void }): ReactNode => {
  const t = useTvText();
  const [off, setOff] = useState<number>();
  useEffect(() => {
    if (listOpen) {
      return;
    }

    fetch('/api/host/songs/switched-off-count')
      .then(readJson<{ count: number }>)
      .then(({ count }) => setOff(count))
      .catch(() => setOff(undefined));
  }, [listOpen]);

  return (
    <Button
      variant="tonal"
      size="lg"
      icon="music"
      meta={off === undefined ? undefined : t.songsLinkOff(off)}
      iconRight="chevron-right"
      full
      data-testid="songs-open"
      onClick={onOpen}
    >
      {t.songsLink}
    </Button>
  );
};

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
  const [confirming, setConfirming] = useState(false);
  const [managing, setManaging] = useState(false);
  const [songsTab, setSongsTab] = useState<SongTab | null>(null);
  const lobby = props.variant === 'lobby';

  return (
    <SettingsDialog
      settings={settings}
      onClose={onClose}
      tv={{
        variant: props.variant,
        titleExtra: (
          <>
            {lobby && <Chip>{t.lobbySettingsBadge}</Chip>}
            <LangSwitch lang={lang} onChange={setLang} className={styles.langSwitch} />
          </>
        ),
        speaker: music.status?.connected && (
          <SpeakerControls
            parts={lobby ? 'volumes' : 'all'}
            status={music.status}
            pickSpeaker={music.pickSpeaker}
            setRevealVolume={music.setRevealVolume}
            setQuietVolume={music.setQuietVolume}
          />
        ),
        fields: (sendChange) => (
          <>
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
          </>
        ),
        lobbyColumn: (sendChange) =>
          props.variant === 'lobby' && (
            <div className={windowStyles.column}>
              <RangeControl
                id="target"
                label={t.targetLabel}
                min={MIN_TARGET}
                max={MAX_TARGET}
                unit={` ${t.cardsUnit(props.target)}`}
                ticks
                saved={props.target}
                onChange={(value) => sendChange(() => tvHost.send({ name: 'target', target: value }))}
              />
              <section className={styles.years} aria-labelledby="years-title">
                <div className={styles.yearsHead}>
                  <h3 id="years-title" className={styles.yearsTitle}>
                    <Icon name="search" size={18} />
                    {t.yearsTitle}
                  </h3>
                  <InfoHint label={t.yearsHintLabel}>{t.yearsHint}</InfoHint>
                </div>
                <YearsPanel refreshKey={songsTab} onShowUnsure={() => setSongsTab('unsure')} />
              </section>
            </div>
          ),
        musicProblem: !lobby && music.problem && (
          <p className={panelStyles.problem} role="alert" data-testid="music-problem">
            {t.musicProblems[music.problem]}
          </p>
        ),
        problem: action.problem,
        buttons: props.variant === 'game' && (
          <>
            <Button
              variant="secondary"
              icon="rotate-ccw"
              data-testid="replay-song"
              disabled={action.sending || props.paused}
              onClick={() => void action.run(() => tvHost.send({ name: 'replaySong' }))}
            >
              {t.replaySong}
            </Button>
            <Button variant="danger" outline icon="x" data-testid="end-game" onClick={() => setConfirming(true)}>
              {t.endGame}
            </Button>
          </>
        ),
        windows: (
          <>
            {songsTab && (
              <SongListScreen
                canPreview={lobby}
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
                onConfirm={() =>
                  void action.run(() => tvHost.send({ name: 'endGame' }))?.then(() => setConfirming(false))
                }
                onCancel={() => setConfirming(false)}
              />
            )}
          </>
        ),
      }}
    />
  );
};
