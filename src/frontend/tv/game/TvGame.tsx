import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

import type { PlayerWithSpends, PlayingTvView } from '../../../shared/game';
import { isLoginLost, type MusicProblem } from '../../../shared/music';
import { HostNextButton } from '../../hostControls/HostNextButton';
import { UndoButton } from '../../hostControls/UndoButton';
import { useFullscreen } from '../../shared/useFullscreen';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Logo } from '../../ui/Logo';
import { ConnectSpotifyButton } from '../ConnectSpotifyButton';
import { Intro } from '../Intro';
import { RulesScreen } from '../RulesScreen';
import { TvSettingsDialog } from '../settings/TvSettingsDialog';
import { TurnSoundOnButton } from '../songFile/TurnSoundOnButton';
import { takeLoginProblem } from '../spotifyLogin';
import { useTvText } from '../tvLang';
import { useMusic } from '../useMusic';
import { useTvHostActions } from '../useTvHostActions';
import { mainScreen } from './mainScreen';
import { PauseCover } from './PauseCover';
import { podiumOf } from './podium';
import { RevealAnimation } from './reveal/RevealAnimation';
import { RevealMain } from './reveal/RevealMain';
import { SongControls } from './SongControls';
import { TradeNotice } from './TradeNotice';
import { rowActionsOf } from './turn/HostPlayPanel';
import { TurnMain } from './turn/TurnMain';
import styles from './TvGame.module.css';

const MS_PER_S = 1_000;

type TvGameProps = {
  view: PlayingTvView;
  /** Lets this page play sound. Runs in the click, before the retry of the song. */
  turnSoundOn: () => void;
};

export const TvGame = ({ view, turnSoundOn }: TvGameProps): ReactNode => {
  const t = useTvText();
  const { table, players } = view;
  const { turn } = table;
  const revealed = turn.step === 'revealed';
  const active = players.find(({ id }) => id === turn.playerId);
  const hostActions = useTvHostActions();
  const { actions, can, sending, isJudging, problem } = hostActions;
  const autoAdvance = revealed ? turn.clock : null;
  const [shownTurnId, setShownTurnId] = useState(turn.reveal?.turnId ?? null);
  const tokenTurnId = turn.reveal?.answer?.tokenGranted ? turn.reveal.turnId : null;
  const [knownAnswerTurnId, setKnownAnswerTurnId] = useState(tokenTurnId);

  if (turn.reveal && turn.reveal.turnId === knownAnswerTurnId && !tokenTurnId) {
    setKnownAnswerTurnId(null);
  }

  const screen = mainScreen(view, shownTurnId);
  const [guide, setGuide] = useState<'rules' | 'intro' | null>(null);
  const [dialog, setDialog] = useState<'settings' | null>(null);
  const music = useMusic();
  const { refresh: refreshMusic } = music;
  const [loginProblem, setLoginProblem] = useState(takeLoginProblem);
  const hasLostLogin = view.problem !== null && isLoginLost(view.problem);

  const isNotStopped = view.problem === 'source-not-stopped';
  const statusProblem = music.status?.problem;
  // Without a login the app cannot stop Spotify, so the retry fails until the host logs in
  const loginToStop = isNotStopped && statusProblem && isLoginLost(statusProblem) ? statusProblem : null;

  if (loginProblem && !hasLostLogin && !isNotStopped) {
    setLoginProblem(undefined);
  }

  useEffect(() => {
    if (view.problem) {
      refreshMusic();
    }
  }, [view.problem, view.turnId, refreshMusic]);

  const fullscreen = useFullscreen();
  const { paused, tieBreak } = table;
  const playArea = useRef<HTMLDivElement>(null);
  const pauseToggle = useRef<HTMLButtonElement>(null);
  const [podiumShown, setPodiumShown] = useState(() => podiumOf(players) !== null);
  const onPodiumEntered = podiumShown ? undefined : () => setPodiumShown(true);

  useLayoutEffect(() => {
    if (paused && playArea.current?.contains(document.activeElement)) {
      pauseToggle.current?.focus();
    }
  }, [paused]);

  const rowActions = (player: PlayerWithSpends) => rowActionsOf(player, hostActions);
  const nextId = view.next.kind === 'turn' ? view.next.playerId : undefined;

  const problemText = (problemNow: MusicProblem): string => {
    if (loginProblem) {
      return t.loginProblems[loginProblem];
    }

    return [problemNow, ...(loginToStop ? [loginToStop] : [])].map((code) => t.musicProblems[code]).join(' ');
  };

  const problemButton = (): ReactNode => {
    if (hasLostLogin) {
      return <ConnectSpotifyButton />;
    }

    const isRetryLocked = sending || !can.retry;

    if (view.problem === 'sound-blocked') {
      return (
        <TurnSoundOnButton
          disabled={isRetryLocked}
          onClick={() => {
            turnSoundOn();
            void actions.retry();
          }}
        />
      );
    }

    return (
      <Button
        variant="secondary"
        icon="rotate-ccw"
        data-testid="retry-music"
        disabled={isRetryLocked}
        onClick={() => void actions.retry()}
      >
        {t.retryMusic}
      </Button>
    );
  };

  const main = (): ReactNode => {
    switch (screen.kind) {
      case 'nobody':
        return (
          <main className={styles.nobody} data-testid="nobody-playing">
            <h1 className={styles.nobodyTitle}>{t.noPlayersTitle}</h1>
            <p>{t.noPlayersLead}</p>
          </main>
        );
      case 'revealAnimation':
        return paused ? null : (
          <RevealAnimation
            kind={screen.animation}
            reveal={screen.reveal}
            spotifyId={view.revealedSpotifyId}
            active={screen.active}
            thief={screen.thief}
            positionText={t.positionShort(screen.bounds)}
            onDone={() => setShownTurnId(screen.reveal.turnId)}
          />
        );
      case 'reveal':
        return (
          <RevealMain
            active={screen.active}
            players={players}
            table={table}
            nextId={nextId}
            result={screen}
            spotifyId={view.revealedSpotifyId}
            onJudge={(accepted) => void actions.verdict({ accepted })}
            isJudging={isJudging}
            rowActions={rowActions}
            onPodiumEntered={onPodiumEntered}
            onKnownAnswerShown={
              knownAnswerTurnId === screen.reveal.turnId ? undefined : () => setKnownAnswerTurnId(screen.reveal.turnId)
            }
          />
        );
      case 'turn':
        return (
          <TurnMain
            active={screen.active}
            turn={screen.turn}
            players={players}
            table={table}
            nextId={nextId}
            answerMode={view.settings.answerMode}
            hostPlay={hostActions}
            rowActions={rowActions}
            onPodiumEntered={onPodiumEntered}
          />
        );
    }
  };

  return (
    <div
      className={styles.board}
      data-testid="tv-game"
      data-screen={screen.kind}
      data-step={turn.step}
      data-paused={paused}
      data-led
    >
      <header className={styles.header}>
        <Logo />
        <div className={styles.pills}>
          {!revealed && (
            <>
              <Chip data-testid="round">{t.round(table.round)}</Chip>
              <Chip>{table.collections.join(' + ')}</Chip>
            </>
          )}
          {active && !active.phone && (
            <Chip tone="yellow" icon="user-check" data-testid="host-plays-for">
              {t.hostPlaysFor(active.name)}
            </Chip>
          )}
        </div>
        {tieBreak ? (
          <Chip tone="teal" data-testid="tie-break">
            {t.tieBreak(players.filter(({ id }) => tieBreak.includes(id)).map(({ name }) => name))}
          </Chip>
        ) : (
          table.lastRound && (
            <Chip tone="teal" data-testid="last-round">
              {t.lastRound}
            </Chip>
          )
        )}
        <div className={styles.headerEnd}>
          <Button
            variant="surface"
            size="sm"
            shape="pill"
            icon="info"
            aria-label={t.rulesOpen}
            title={t.rulesOpen}
            data-testid="rules-open"
            onClick={() => setGuide('rules')}
          />
          {fullscreen.supported && (
            <Button
              variant="surface"
              size="sm"
              shape="pill"
              icon={fullscreen.active ? 'minimize' : 'maximize'}
              aria-label={fullscreen.active ? t.fullscreenExit : t.fullscreen}
              title={fullscreen.active ? t.fullscreenExit : t.fullscreen}
              pressed={fullscreen.active}
              data-testid="fullscreen-toggle"
              onClick={fullscreen.toggle}
            />
          )}
        </div>
      </header>

      <div ref={playArea} className={styles.playArea} inert={paused}>
        {view.problem && (
          <div className={styles.musicProblem} role="alert" data-testid="game-music-problem">
            <span>{problemText(view.problem)}</span>
            {problemButton()}
            {loginToStop && <ConnectSpotifyButton />}
          </div>
        )}

        {main()}

        <TradeNotice trade={table.trade} players={players} />
      </div>

      {paused && <PauseCover />}

      <footer className={styles.footer}>
        <SongControls
          status={music.status}
          quietVolumePlays={!revealed}
          setRevealVolume={music.setRevealVolume}
          setQuietVolume={music.setQuietVolume}
          paused={paused}
          pauseToggleRef={pauseToggle}
          songId={view.turnId}
          songPlayId={view.songPlayId}
          startMs={view.settings.songStart * MS_PER_S}
          durationMs={view.songDurationMs}
          revealed={revealed}
          isPlacing={turn.step === 'placing'}
          canSeek={can.seek}
          canRepeat={can.repeatTurn}
          canOmitSong={can.omitSong}
          disabled={sending}
          onTogglePause={() => void (paused ? actions.resume() : actions.pause())}
          onSeek={actions.seek}
          onRepeat={() => void actions.repeatTurn()}
          onOmitSong={() => void actions.omitSong()}
        />
        {problem && (
          <span className={styles.footerProblem} role="alert" data-testid="next-problem">
            {t.gameErrors[problem]}
          </span>
        )}
        <div className={styles.controls}>
          <UndoButton undo={view.undo} hostActions={hostActions} />
          <Button
            variant="secondary"
            icon="settings"
            data-testid="game-settings-open"
            onClick={() => setDialog('settings')}
          >
            {t.settings}
          </Button>
          {autoAdvance && (
            <Button
              variant="secondary"
              icon="pause"
              aria-label={t.autoAdvanceStop}
              title={t.autoAdvanceStop}
              data-testid="auto-advance-stop"
              disabled={sending}
              onClick={() => void actions.stopAutoAdvance()}
            />
          )}
          <HostNextButton
            view={view}
            disabled={sending || isJudging || !can.next}
            onClick={() => void actions.next()}
          />
        </div>
      </footer>

      {guide === 'rules' && (
        <RulesScreen
          settings={view.settings}
          target={table.target}
          onAnimation={() => setGuide('intro')}
          onClose={() => setGuide(null)}
        />
      )}
      {guide === 'intro' && <Intro settings={view.settings} target={table.target} onClose={() => setGuide('rules')} />}
      {dialog === 'settings' && (
        <TvSettingsDialog
          variant="game"
          needsLogin={hasLostLogin || loginToStop !== null}
          settings={view.settings}
          music={music}
          players={players}
          table={table}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
};
