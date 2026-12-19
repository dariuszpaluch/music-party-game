import { useEffect, useRef, useState, type ReactNode } from 'react';

import type { TvView, PublicPlayer, TableView, TradeView } from '../../../shared/game';
import { VOLUME_MAX, type MusicStatus } from '../../../shared/music';
import type { Dictionary, GameProblem } from '../../shared/i18n';
import { postAction } from '../../shared/postAction';
import { revealKind } from '../../shared/reveal';
import { positionBounds } from '../../shared/timeline';
import { nextPlayerOf } from '../../shared/turnList';
import { secondsLeft, useCountdown } from '../../shared/useCountdown';
import { useFullscreen } from '../../shared/useFullscreen';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Icon } from '../../ui/Icon';
import { Logo } from '../../ui/Logo';
import { NextButton, type NextState } from '../../ui/NextButton';
import { Slider } from '../../ui/Slider';
import { Intro } from '../Intro';
import { RulesScreen } from '../RulesScreen';
import { SettingsDialog } from '../SettingsDialog';
import { useSlider } from '../SettingsPanel';
import { useTvText } from '../tvLang';
import { UndoButton } from '../UndoButton';
import { useMusic } from '../useMusic';
import { rowActionsOf, type HostPlay } from './HostPlayPanel';
import { RevealAnimation } from './RevealAnimation';
import { RevealMain } from './RevealMain';
import { SongControls } from './SongControls';
import { TurnMain } from './TurnMain';
import styles from './TvGame.module.css';

const MS_PER_S = 1_000;

export type GameView = TvView & { table: TableView };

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

const SpeakerStatus = ({
  status,
  setRevealVolume,
  revealed,
}: {
  status: MusicStatus | undefined;
  setRevealVolume: (percent: number) => Promise<void>;
  revealed: boolean;
}): ReactNode => {
  const t = useTvText();
  const { inputProps } = useSlider(status?.revealVolume ?? 0, (percent) => void setRevealVolume(percent));

  if (!status?.speaker) {
    return null;
  }

  const noVolume = status.devices.some((device) => device.id === status.speaker?.id && !device.supportsVolume);

  return (
    <div className={styles.speaker} data-testid="speaker-status">
      <Icon name={revealed ? 'volume-2' : 'volume-1'} size={20} />
      <span>{status.speaker.name}</span>
      <Slider
        className={styles.volume}
        compact
        label={t.revealVolumeLabel}
        min={0}
        max={VOLUME_MAX}
        unit="%"
        title={t.quietVolumeHint(status.quietVolume)}
        data-testid="header-volume"
        disabled={noVolume}
        {...inputProps}
      />
    </div>
  );
};

const nextStateOf = (revealed: boolean, isCounting: boolean, isWaitingForVerdict: boolean): NextState => {
  if (!revealed) {
    return 'locked';
  }

  if (isCounting) {
    return 'counting';
  }

  return isWaitingForVerdict ? 'waiting' : 'ready';
};

const nextLabelOf = (
  t: Dictionary,
  revealed: boolean,
  finalTurn: boolean,
  nextPlayer: ReturnType<typeof nextPlayerOf>,
): string => {
  if (revealed && finalTurn) {
    return t.showResults;
  }

  return revealed && nextPlayer ? t.nextPlayer(nextPlayer.name) : t.nextAfterReveal;
};

export const TvGame = ({ view }: { view: GameView }): ReactNode => {
  const t = useTvText();
  const { table, players } = view;
  const { turn } = table;
  const revealed = turn.reveal !== null;
  const active = players.find(({ id }) => id === turn.playerId);
  const nextPlayer = nextPlayerOf(table, players);
  const finalTurn = table.lastRound && !table.tieBreak && table.order.at(-1) === turn.playerId;
  const [sending, setSending] = useState(false);
  const autoAdvance = turn.clock?.name === 'autoAdvance' ? turn.clock : null;
  const autoAdvanceLeft = useCountdown(autoAdvance);
  const [shownTurnId, setShownTurnId] = useState(turn.reveal?.turnId ?? null);
  const kind = turn.reveal ? revealKind(turn.reveal) : null;
  const showReveal = turn.reveal !== null && kind !== null && turn.reveal.turnId !== shownTurnId;
  const waitingForVerdict = turn.reveal?.answer?.verdict === 'pending';
  const [problem, setProblem] = useState<GameProblem | null>(null);
  const [guide, setGuide] = useState<'rules' | 'intro' | null>(null);
  const [dialog, setDialog] = useState<'settings' | null>(null);
  const music = useMusic();
  const fullscreen = useFullscreen();
  const { paused } = table;

  const judge = (accepted: boolean): void => {
    if (!turn.reveal) {
      return;
    }

    setSending(true);
    postAction('/api/host/game/verdict', { accepted, turnId: turn.reveal.turnId })
      .then(setProblem)
      .finally(() => setSending(false));
  };

  const send = (
    action: 'next' | 'stop-auto-advance' | 'retry' | 'pause' | 'resume' | 'omit-song' | 'repeat-turn' | 'seek',
  ): Promise<void> => {
    setSending(true);
    const body =
      action === 'next' || action === 'omit-song' || action === 'repeat-turn' || action === 'stop-auto-advance'
        ? { turnId: view.turnId }
        : {};

    return postAction(`/api/host/game/${action}`, body)
      .then(setProblem)
      .finally(() => setSending(false));
  };

  const placing = turn.step === 'placing';
  const quietVolumePlays = turn.step !== 'revealed';
  const hostPlay: HostPlay = {
    busy: sending,
    act: (action, body = {}) => {
      setSending(true);
      void postAction(`/api/host/game/host-play/${action}`, { ...body, turnId: view.turnId })
        .then(setProblem)
        .finally(() => setSending(false));
    },
  };
  const rowActions = (player: PublicPlayer) => rowActionsOf(player, table, hostPlay);
  const nextLabel = nextLabelOf(t, revealed, finalTurn, nextPlayer);
  const nextState = nextStateOf(revealed, autoAdvance !== null, waitingForVerdict);

  const mainScreen = (current: NonNullable<typeof active>): ReactNode => {
    if (turn.reveal && showReveal && kind) {
      return (
        <RevealAnimation
          kind={kind}
          reveal={turn.reveal}
          spotifyId={view.revealedSpotifyId}
          active={current}
          thief={players.find(({ id }) => id === turn.reveal?.stolenBy)}
          positionText={t.positionShort(
            positionBounds(
              turn.reveal.outcome === 'right'
                ? current.timeline.filter((_, i) => i !== turn.position)
                : current.timeline,
              turn.position ?? 0,
            ),
          )}
          onDone={() => setShownTurnId(turn.reveal?.turnId ?? null)}
        />
      );
    }

    if (turn.reveal) {
      return (
        <RevealMain
          active={current}
          players={players}
          table={table}
          position={turn.position ?? 0}
          reveal={turn.reveal}
          spotifyId={view.revealedSpotifyId}
          onJudge={judge}
          judging={sending}
          rowActions={rowActions}
        />
      );
    }

    return (
      <TurnMain
        active={current}
        players={players}
        table={table}
        position={turn.position}
        confirmedSelection={turn.confirmedSelection}
        selection={turn.selection}
        steal={turn.steal}
        clock={turn.clock}
        ask={turn.ask}
        answerMode={view.settings.answerMode}
        hostPlay={hostPlay}
        hostTurn={!current.phone}
        rowActions={rowActions}
      />
    );
  };

  return (
    <div className={styles.board} data-testid="tv-game" data-step={turn.step} data-paused={paused} data-led>
      <header className={styles.header}>
        <Logo />
        {revealed ? (
          <span className={styles.headerText}>{t.revealRound(table.round)}</span>
        ) : (
          <div className={styles.pills}>
            <Chip data-testid="round">{t.round(table.round)}</Chip>
            <Chip>{table.collections.join(' + ')}</Chip>
            {active && !active.phone && (
              <Chip tone="yellow" icon="user-check" data-testid="host-plays-for">
                {t.hostPlaysFor(active.name)}
              </Chip>
            )}
          </div>
        )}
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
          <SpeakerStatus status={music.status} setRevealVolume={music.setRevealVolume} revealed={revealed} />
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

      {paused && (
        <div className={styles.paused} role="status" data-testid="paused-banner">
          <Icon name="pause" size={28} strokeWidth={2.5} />
          <span className={styles.pausedTitle}>{t.pausedTitle}</span>
          <span>{t.pausedTv}</span>
        </div>
      )}

      <TradeNotice trade={table.trade} players={players} />

      {view.problem && (
        <div className={styles.musicProblem} role="alert" data-testid="game-music-problem">
          <span>{t.musicProblems[view.problem]}</span>
          {!revealed && (
            <Button
              variant="secondary"
              icon="refresh-cw"
              data-testid="retry-music"
              disabled={sending}
              onClick={() => send('retry')}
            >
              {t.retryMusic}
            </Button>
          )}
        </div>
      )}

      {!active && (
        <main className={styles.nobody} data-testid="nobody-playing">
          <h1 className={styles.nobodyTitle}>{t.noPlayersTitle}</h1>
          <p>{t.noPlayersLead}</p>
        </main>
      )}
      {active && mainScreen(active)}

      <footer className={styles.footer}>
        <SongControls
          status={music.status}
          quietVolumePlays={quietVolumePlays}
          setRevealVolume={music.setRevealVolume}
          setQuietVolume={music.setQuietVolume}
          paused={paused}
          songId={view.turnId}
          startMs={view.settings.songStart * MS_PER_S}
          durationMs={view.songDurationMs}
          revealed={revealed}
          canSeek={!paused}
          canRepeat={placing && !paused}
          canOmitSong={placing && !paused}
          disabled={sending}
          onTogglePause={() => void send(paused ? 'resume' : 'pause')}
          onSeek={() => send('seek')}
          onRepeat={() => void send('repeat-turn')}
          onOmitSong={() => void send('omit-song')}
        />
        {problem && (
          <span className={styles.footerProblem} role="alert" data-testid="next-problem">
            {t.gameErrors[problem]}
          </span>
        )}
        <div className={styles.controls}>
          <UndoButton undo={view.undo} paused={paused} onProblem={setProblem} />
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
              onClick={() => void send('stop-auto-advance')}
            />
          )}
          <NextButton
            lang={t.lang}
            state={nextState}
            seconds={secondsLeft(autoAdvanceLeft)}
            fill={autoAdvance ? 1 - Math.min(1, autoAdvanceLeft / autoAdvance.durationMs) : 0}
            data-testid="next-turn"
            disabled={!revealed || sending || paused}
            onClick={() => void send('next')}
          >
            {nextLabel}
          </NextButton>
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
        <SettingsDialog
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
