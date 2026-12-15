import { useEffect, useRef, useState, type ReactNode } from 'react';

import { EDITIONS } from '../../../shared/decks';
import type { HostView, PublicPlayer, TableView, TradeView } from '../../../shared/game';
import { VOLUME_MAX, type MusicStatus } from '../../../shared/music';
import { DICTIONARY, type GameProblem } from '../../shared/i18n';
import { postAction } from '../../shared/postAction';
import { revealKind } from '../../shared/reveal';
import { gapBounds } from '../../shared/timeline';
import { nextPlayerOf } from '../../shared/turnList';
import { secondsLeft, useCountdown } from '../../shared/useCountdown';
import { useFullscreen } from '../../shared/useFullscreen';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Icon } from '../../ui/Icon';
import { Logo } from '../../ui/Logo';
import { NextButton } from '../../ui/NextButton';
import { Slider } from '../../ui/Slider';
import { Intro } from '../Intro';
import { RulesScreen } from '../RulesScreen';
import { SettingsDialog } from '../SettingsDialog';
import { useSlider } from '../SettingsPanel';
import { UndoButton } from '../UndoButton';
import { useMusic } from '../useMusic';
import styles from './HostGame.module.css';
import { rowActionsOf, type HostPlay } from './HostPlayPanel';
import { RevealAnimation } from './RevealAnimation';
import { RevealMain } from './RevealMain';
import { SongControls } from './SongControls';
import { TurnMain } from './TurnMain';

const t = DICTIONARY.pl;
const MS_PER_S = 1_000;

/** A host view of a running game. */
export type GameView = HostView & { table: TableView };

/** How long the notice of a trade stays on the TV. */
const TRADE_NOTICE_MS = 7_000;

/**
 * A short notice when a player trades tokens for a card. A trade that was already there when the screen opened is not
 * announced again.
 * @param props - The last trade of the game and everyone at the table.
 * @returns the notice, or nothing.
 */
const TradeNotice = ({ trade, players }: { trade: TradeView | null; players: PublicPlayer[] }): ReactNode => {
  const [shown, setShown] = useState<TradeView | null>(null);
  const seen = useRef(trade?.id ?? 0);
  const id = trade?.id;
  useEffect(() => {
    // An undone trade takes the id back (or clears it): hide its notice, and the next trade is new again
    if (!trade || trade.id < seen.current) {
      seen.current = trade?.id ?? 0;
      setShown(null);
      return undefined;
    }
    if (trade.id === seen.current) return undefined;
    seen.current = trade.id;
    setShown(trade);
    const timer = setTimeout(() => setShown(null), TRADE_NOTICE_MS);
    return () => clearTimeout(timer);
    // A new view brings a new `trade` object for the same trade: only the id says it is a new one
  }, [id]);
  const trader = players.find((player) => player.id === shown?.playerId);
  if (!shown || !trader) return null;
  return (
    <div className={styles.tradeNotice} role="status" data-testid="trade-notice">
      <Icon name="refresh-cw" size={26} strokeWidth={2.5} />
      <span>{t.tradeNotice(trader.name, shown.card)}</span>
    </div>
  );
};

/**
 * The speaker and the volume (the most it plays, at the reveal) in the header, the same slider as in the settings.
 * While the players guess the speaker plays the guess volume (quieter icon, set in the settings).
 * @param props - The music status and its volume action, and whether the song is revealed.
 * @returns the speaker line, or nothing while the status loads.
 */
const SpeakerStatus = ({
  status,
  setVolume,
  revealed,
}: {
  status: MusicStatus | undefined;
  setVolume: (percent: number) => Promise<void>;
  revealed: boolean;
}): ReactNode => {
  const { inputProps } = useSlider(status?.volume ?? 0, (percent) => void setVolume(percent));
  if (!status?.speaker) return null;
  const noVolume = status.devices.some((device) => device.id === status.speaker?.id && !device.supportsVolume);
  return (
    <div className={styles.speaker} data-testid="speaker-status">
      <Icon name={revealed ? 'volume-2' : 'volume-1'} size={20} />
      <span>{status.speaker.name}</span>
      <Slider
        className={styles.volume}
        compact
        label={t.volumeLabel}
        min={0}
        max={VOLUME_MAX}
        unit="%"
        title={t.guessVolumeHint(status.guessVolume)}
        data-testid="header-volume"
        disabled={noVolume}
        {...inputProps}
      />
    </div>
  );
};

/**
 * The host screen during the game (docs/mockups/Main.dc.html and Host-Reveal.dc.html, without steal):
 * header, the turn or the reveal, and the host controls with "Next".
 * @param props - The host view of a running game.
 * @returns the screen.
 */
export const HostGame = ({ view }: { view: GameView }): ReactNode => {
  const { table, players } = view;
  const { turn } = table;
  const revealed = turn.reveal !== null;
  const active = players.find(({ id }) => id === turn.playerId);
  const nextPlayer = nextPlayerOf(table, players);
  // The last turn of the last round: "Next" shows the results
  const finalTurn = table.lastRound && !table.tieBreak && table.order.at(-1) === turn.playerId;
  const [sending, setSending] = useState(false);
  // The countdown of "Następny" after the reveal; the button fills while it runs
  const autoNext = turn.clock?.name === 'autoNext' ? turn.clock : null;
  const autoNextLeft = useCountdown(autoNext);
  // The show of a reveal plays once per turn. A screen that opens on a reveal already there (a reload) skips it.
  const [shownTurnId, setShownTurnId] = useState(turn.reveal?.turnId ?? null);
  const kind = turn.reveal ? revealKind(turn.reveal) : null;
  const showReveal = turn.reveal !== null && kind !== null && turn.reveal.turnId !== shownTurnId;
  const waitingForVerdict = turn.reveal?.answer?.verdict === 'pending';
  const [problem, setProblem] = useState<GameProblem | null>(null);
  // The rules (and from there the intro again) cover the screen; the game runs on under them
  const [guide, setGuide] = useState<'rules' | 'intro' | null>(null);
  const [dialog, setDialog] = useState<'settings' | null>(null);
  const music = useMusic();
  const fullscreen = useFullscreen();
  const { paused } = table;
  const editions = table.editions.map((code) => EDITIONS.find((edition) => edition.code === code)?.name.pl ?? code);

  const judge = (accepted: boolean): void => {
    if (!turn.reveal) return;
    setSending(true);
    // The turn id keeps a late click from judging the next turn
    postAction('/api/host/game/answer', { accepted, turnId: turn.reveal.turnId })
      .then(setProblem)
      .finally(() => setSending(false));
  };

  const send = (
    action: 'next' | 'stop-auto-next' | 'retry' | 'pause' | 'resume' | 'disable-song' | 'repeat-turn' | 'seek',
  ): Promise<void> => {
    setSending(true);
    // The turn id keeps a double click from acting on the next song
    const body =
      action === 'next' || action === 'disable-song' || action === 'repeat-turn' || action === 'stop-auto-next'
        ? { turnId: view.turnId }
        : {};
    return postAction(`/api/host/game/${action}`, body)
      .then(setProblem)
      .finally(() => setSending(false));
  };
  // "Pauza" asks nothing: it must be fast when the doorbell rings, and "Wznów" undoes it
  const guessing = turn.step === 'guessing';
  // Same rule as the speaker (turnEffects): every step before the reveal plays the guess volume
  const guessVolume = turn.step !== 'revealed';
  // The host's moves for players without a phone (turn steps, steal and trade): each goes to `/host-play/<action>`
  const hostPlay: HostPlay = {
    busy: sending,
    act: (action, body = {}) => {
      setSending(true);
      // The turn id keeps a late click from acting on the next turn
      void postAction(`/api/host/game/host-play/${action}`, { ...body, turnId: view.turnId })
        .then(setProblem)
        .finally(() => setSending(false));
    },
  };
  const rowActions = (player: PublicPlayer) => rowActionsOf(player, table, hostPlay);
  const nextState = !revealed ? 'locked' : autoNext ? 'counting' : waitingForVerdict ? 'waiting' : 'ready';

  return (
    <div className={styles.board} data-testid="host-game" data-step={turn.step} data-paused={paused} data-led>
      <header className={styles.header}>
        <Logo />
        {revealed ? (
          <span className={styles.headerText}>{t.revealRound(table.round)}</span>
        ) : (
          <div className={styles.pills}>
            <Chip data-testid="round">{t.round(table.round)}</Chip>
            <Chip>{editions.join(' + ')}</Chip>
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
          <SpeakerStatus status={music.status} setVolume={music.setVolume} revealed={revealed} />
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
      {active &&
        (turn.reveal && showReveal && kind ? (
          <RevealAnimation
            kind={kind}
            reveal={turn.reveal}
            active={active}
            thief={players.find(({ id }) => id === turn.reveal?.stolenBy)}
            gapText={t.gapShort(
              gapBounds(
                turn.reveal.outcome === 'right' ? active.timeline.filter((_, i) => i !== turn.gap) : active.timeline,
                turn.gap ?? 0,
              ),
            )}
            onDone={() => setShownTurnId(turn.reveal?.turnId ?? null)}
          />
        ) : turn.reveal ? (
          <RevealMain
            active={active}
            players={players}
            table={table}
            gap={turn.gap ?? 0}
            reveal={turn.reveal}
            onJudge={judge}
            judging={sending}
            rowActions={rowActions}
          />
        ) : (
          <TurnMain
            active={active}
            players={players}
            table={table}
            gap={turn.gap}
            pickedGap={turn.pickedGap}
            selectedGap={turn.selectedGap}
            steal={turn.steal}
            clock={turn.clock}
            ask={turn.ask}
            answerMode={view.settings.answerMode}
            hostPlay={hostPlay}
            hostTurn={!active.phone}
            rowActions={rowActions}
          />
        ))}

      <footer className={styles.footer}>
        <SongControls
          status={music.status}
          guessVolume={guessVolume}
          setVolume={music.setVolume}
          setGuessVolume={music.setGuessVolume}
          paused={paused}
          songId={view.turnId}
          startMs={view.settings.songStart * MS_PER_S}
          durationMs={view.songDurationMs}
          revealed={revealed}
          canSeek={!paused}
          canRepeat={guessing && !paused}
          canSkip={guessing && !paused}
          disabled={sending}
          onTogglePause={() => void send(paused ? 'resume' : 'pause')}
          onSeek={() => send('seek')}
          onRepeat={() => void send('repeat-turn')}
          onSkip={() => void send('disable-song')}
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
          {autoNext && (
            <Button
              variant="secondary"
              icon="pause"
              aria-label={t.autoNextStop}
              title={t.autoNextStop}
              data-testid="auto-next-stop"
              disabled={sending}
              onClick={() => void send('stop-auto-next')}
            />
          )}
          <NextButton
            state={nextState}
            seconds={secondsLeft(autoNextLeft)}
            fill={autoNext ? 1 - Math.min(1, autoNextLeft / autoNext.durationMs) : 0}
            data-testid="next-turn"
            disabled={!revealed || sending || paused}
            onClick={() => void send('next')}
          >
            {revealed && finalTurn
              ? t.showResults
              : revealed && nextPlayer
                ? t.nextPlayer(nextPlayer.name)
                : t.nextAfterReveal}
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
