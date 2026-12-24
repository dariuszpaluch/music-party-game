import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

import type { PlayerWithSpends, PublicPlayer, TradeView } from '../../../shared/game';
import { isLoginLost } from '../../../shared/music';
import type { HostAction } from '../../hostControls/hostActions';
import { HostNextButton } from '../../hostControls/HostNextButton';
import { UndoButton } from '../../hostControls/UndoButton';
import { useAction } from '../../shared/useAction';
import { useFullscreen } from '../../shared/useFullscreen';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Icon } from '../../ui/Icon';
import { Logo } from '../../ui/Logo';
import { Intro } from '../Intro';
import { RulesScreen } from '../RulesScreen';
import { openSpotifyLogin, takeLoginProblem } from '../spotifyLogin';
import { tvHost } from '../tvHost';
import { useTvText } from '../tvLang';
import { TvSettingsDialog } from '../TvSettingsDialog';
import { useMusic } from '../useMusic';
import { rowActionsOf, type HostPlay } from './HostPlayPanel';
import { mainScreen, type GameView } from './mainScreen';
import { PauseCover } from './PauseCover';
import { podiumOf } from './podium';
import { RevealAnimation } from './RevealAnimation';
import { RevealMain } from './RevealMain';
import { SongControls } from './SongControls';
import { TurnMain } from './TurnMain';
import styles from './TvGame.module.css';

const MS_PER_S = 1_000;

const TRADE_NOTICE_MS = 7_000;

const TradeNotice = ({ trade, players }: { trade: TradeView | null; players: PublicPlayer[] }): ReactNode => {
  const t = useTvText();
  const [shown, setShown] = useState<TradeView | null>(null);
  const seen = useRef(trade?.id ?? 0);
  const id = trade?.id;
  useEffect(() => {
    if (!trade || trade.id < seen.current) {
      seen.current = trade?.id ?? 0;
      setShown(null);

      return undefined;
    }

    if (trade.id === seen.current) {
      return undefined;
    }

    seen.current = trade.id;
    setShown(trade);
    const timer = setTimeout(() => setShown(null), TRADE_NOTICE_MS);

    return () => clearTimeout(timer);
  }, [id]);
  const trader = players.find((player) => player.id === shown?.playerId);

  if (!shown || !trader) {
    return null;
  }

  return (
    <div className={styles.tradeNotice} role="status" data-testid="trade-notice">
      <Icon name="refresh-cw" size={26} strokeWidth={2.5} />
      <span>{t.tradeNotice(trader.name, shown.card)}</span>
    </div>
  );
};

export const TvGame = ({ view }: { view: GameView }): ReactNode => {
  const t = useTvText();
  const { table, players } = view;
  const { turn } = table;
  const revealed = turn.reveal !== null;
  const active = players.find(({ id }) => id === turn.playerId);
  const verdictAction = useAction();
  const otherAction = useAction();
  const action: typeof otherAction = {
    ...otherAction,
    run: (request) => {
      const sent = otherAction.run(request);

      if (sent) {
        verdictAction.clear();
      }

      return sent;
    },
  };
  const { sending } = action;
  const problem = verdictAction.problem ?? action.problem;
  const autoAdvance = turn.clock?.name === 'autoAdvance' ? turn.clock : null;
  const [shownTurnId, setShownTurnId] = useState(turn.reveal?.turnId ?? null);
  const screen = mainScreen(view, shownTurnId);
  const [guide, setGuide] = useState<'rules' | 'intro' | null>(null);
  const [dialog, setDialog] = useState<'settings' | null>(null);
  const music = useMusic();
  const [loginProblem, setLoginProblem] = useState(takeLoginProblem);
  const hasLostLogin = view.problem !== null && isLoginLost(view.problem);

  if (loginProblem && !hasLostLogin) {
    setLoginProblem(undefined);
  }

  const fullscreen = useFullscreen();
  const { paused } = table;
  const playArea = useRef<HTMLDivElement>(null);
  const pauseToggle = useRef<HTMLButtonElement>(null);
  const [podiumShown, setPodiumShown] = useState(() => podiumOf(players) !== null);
  const onPodiumEntered = podiumShown ? undefined : () => setPodiumShown(true);

  useLayoutEffect(() => {
    if (paused && playArea.current?.contains(document.activeElement)) {
      pauseToggle.current?.focus();
    }
  }, [paused]);

  const send = (hostAction: HostAction) => action.run(() => tvHost.send(hostAction, view.turnId));

  const judge = (accepted: boolean): void => {
    if (!turn.reveal) {
      return;
    }

    action.clear();
    void verdictAction.run(() => tvHost.send({ name: 'verdict', accepted }, view.turnId));
  };

  const placing = turn.step === 'placing';
  const quietVolumePlays = turn.step !== 'revealed';
  const hostPlay: HostPlay = {
    busy: sending,
    act: (hostAction) => void send(hostAction),
  };
  const rowActions = (player: PlayerWithSpends) => rowActionsOf(player, hostPlay);
  const nextId = view.next?.kind === 'turn' ? view.next.playerId : undefined;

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
            position={turn.position ?? 0}
            reveal={screen.reveal}
            spotifyId={view.revealedSpotifyId}
            onJudge={judge}
            isJudging={verdictAction.sending}
            rowActions={rowActions}
            onPodiumEntered={onPodiumEntered}
          />
        );
      case 'turn':
        return (
          <TurnMain
            active={screen.active}
            players={players}
            table={table}
            nextId={nextId}
            answerMode={view.settings.answerMode}
            hostPlay={hostPlay}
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
        {table.tieBreak ? (
          <Chip tone="teal" data-testid="tie-break">
            {t.tieBreak(players.filter(({ id }) => table.tieBreak?.includes(id)).map(({ name }) => name))}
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
            <span>{loginProblem ? t.loginProblems[loginProblem] : t.musicProblems[view.problem]}</span>
            {screen.kind !== 'nobody' &&
              (hasLostLogin ? (
                <Button variant="primary" icon="music" data-testid="connect-spotify" onClick={openSpotifyLogin}>
                  {t.connectSpotify}
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  icon="rotate-ccw"
                  data-testid="retry-music"
                  disabled={sending}
                  onClick={() => void send({ name: 'retry' })}
                >
                  {t.retryMusic}
                </Button>
              ))}
          </div>
        )}

        {main()}

        <TradeNotice trade={table.trade} players={players} />
      </div>

      {paused && <PauseCover />}

      <footer className={styles.footer}>
        <SongControls
          status={music.status}
          quietVolumePlays={quietVolumePlays}
          setRevealVolume={music.setRevealVolume}
          setQuietVolume={music.setQuietVolume}
          paused={paused}
          pauseToggleRef={pauseToggle}
          songId={view.turnId}
          songPlayId={view.songPlayId}
          startMs={view.settings.songStart * MS_PER_S}
          durationMs={view.songDurationMs}
          revealed={revealed}
          canSeek={!paused}
          canRepeat={placing && !paused}
          canOmitSong={placing && !paused}
          disabled={sending}
          onTogglePause={() => void send({ name: paused ? 'resume' : 'pause' })}
          onSeek={() => send({ name: 'seek' })}
          onRepeat={() => void send({ name: 'repeatTurn' })}
          onOmitSong={() => void send({ name: 'omitSong' })}
        />
        {problem && (
          <span className={styles.footerProblem} role="alert" data-testid="next-problem">
            {t.gameErrors[problem]}
          </span>
        )}
        <div className={styles.controls}>
          <UndoButton undo={view.undo} paused={paused} action={action} />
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
              onClick={() => void send({ name: 'stopAutoAdvance' })}
            />
          )}
          <HostNextButton
            view={view}
            disabled={sending || verdictAction.sending}
            onClick={() => void send({ name: 'next' })}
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
          settings={view.settings}
          music={music}
          players={players}
          table={table}
          paused={paused}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
};
