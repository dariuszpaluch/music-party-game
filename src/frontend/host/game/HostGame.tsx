import { useEffect, useRef, useState, type ReactNode } from 'react';

import { EDITIONS } from '../../../shared/decks';
import type { HostView, PublicPlayer, TableView, TradeView } from '../../../shared/game';
import { VOLUME_MAX, type MusicStatus } from '../../../shared/music';
import { Brand } from '../../shared/Brand';
import { DICTIONARY, type GameProblem } from '../../shared/i18n';
import { Icon } from '../../shared/Icon';
import { postAction } from '../../shared/postAction';
import { revealKind } from '../../shared/reveal';
import { gapBounds } from '../../shared/timeline';
import { secondsLeft, useCountdown } from '../../shared/useCountdown';
import { useFullscreen } from '../../shared/useFullscreen';
import { Intro } from '../Intro';
import { PlayersDialog } from '../PlayersDialog';
import { RulesScreen } from '../RulesScreen';
import { SettingsDialog } from '../SettingsDialog';
import { useSlider } from '../SettingsPanel';
import { UndoButton } from '../UndoButton';
import { useMusic } from '../useMusic';
import styles from './HostGame.module.css';
import { RowActions, type HostPlay } from './HostPlayPanel';
import { prefersReducedMotion, RevealAnimation } from './RevealAnimation';
import { RevealMain } from './RevealMain';
import { SongControls } from './SongControls';
import { TurnMain } from './TurnMain';

const t = DICTIONARY.pl;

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
 * The player after the active one in the turn order.
 * @param table - The table.
 * @param players - Everyone at the table.
 */
const nextPlayerOf = ({ order, turn, tieBreak }: TableView, players: PublicPlayer[]): PublicPlayer | undefined => {
  // In a tie-break only the tied leaders take turns
  const playing = tieBreak?.length ? order.filter((id) => tieBreak.includes(id)) : order;
  return players.find(({ id }) => id === playing[(playing.indexOf(turn.playerId) + 1) % playing.length]);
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
  const { value, inputProps } = useSlider(status?.volume ?? 0, (percent) => void setVolume(percent));
  if (!status?.speaker) return null;
  const noVolume = status.devices.some((device) => device.id === status.speaker?.id && !device.supportsVolume);
  return (
    <div className={styles.speaker} data-testid="speaker-status">
      <Icon name={revealed ? 'volume-2' : 'volume-1'} size={20} />
      <span>{status.speaker.name}</span>
      <input
        type="range"
        min={0}
        max={VOLUME_MAX}
        className={revealed ? `${styles.volume} ${styles.volumeLoud}` : styles.volume}
        aria-label={t.volumeLabel}
        title={t.guessVolumeHint(status.guessVolume)}
        data-testid="header-volume"
        disabled={noVolume}
        {...inputProps}
      />
      <span>{value}%</span>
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
  const showReveal =
    turn.reveal !== null && kind !== null && turn.reveal.turnId !== shownTurnId && !prefersReducedMotion();
  const waitingForVerdict = turn.reveal?.answer?.verdict === 'pending';
  const [problem, setProblem] = useState<GameProblem | null>(null);
  // The rules (and from there the intro again) cover the screen; the game runs on under them
  const [guide, setGuide] = useState<'rules' | 'intro' | null>(null);
  const [dialog, setDialog] = useState<'players' | 'settings' | null>(null);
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
      action === 'disable-song' || action === 'repeat-turn' || action === 'stop-auto-next'
        ? { turnId: view.turnId }
        : {};
    return postAction(`/api/host/game/${action}`, body)
      .then(setProblem)
      .finally(() => setSending(false));
  };
  // "Pauza" asks nothing: it must be fast when the doorbell rings, and "Wznów" undoes it
  const guessing = turn.step === 'guessing';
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
  const rowActions = (player: PublicPlayer): ReactNode => (
    <RowActions player={player} table={table} hostPlay={hostPlay} />
  );

  return (
    <div className={styles.board} data-testid="host-game" data-step={turn.step} data-paused={paused}>
      <header className={styles.header}>
        <Brand tv />
        {revealed ? (
          <span className={styles.headerText}>{t.revealRound(table.round)}</span>
        ) : (
          <div className={styles.pills}>
            <span className={styles.pill} data-testid="round">
              {t.round(table.round)}
            </span>
            <span className={styles.pill}>{editions.join(' + ')}</span>
          </div>
        )}
        {table.tieBreak ? (
          <span className={styles.lastRound} data-testid="tie-break">
            {t.tieBreak(players.filter(({ id }) => table.tieBreak?.includes(id)).map(({ name }) => name))}
          </span>
        ) : (
          table.lastRound && (
            <span className={styles.lastRound} data-testid="last-round">
              {t.lastRound}
            </span>
          )
        )}
        <div className={styles.headerEnd}>
          {fullscreen.supported && (
            <button
              type="button"
              className={styles.infoButton}
              aria-label={fullscreen.active ? t.fullscreenExit : t.fullscreen}
              title={fullscreen.active ? t.fullscreenExit : t.fullscreen}
              aria-pressed={fullscreen.active}
              data-testid="fullscreen-toggle"
              onClick={fullscreen.toggle}
            >
              <Icon name={fullscreen.active ? 'minimize' : 'maximize'} size={22} />
            </button>
          )}
          <SpeakerStatus status={music.status} setVolume={music.setVolume} revealed={revealed} />
          <button
            type="button"
            className={styles.infoButton}
            aria-label={t.rulesOpen}
            title={t.rulesOpen}
            data-testid="rules-open"
            onClick={() => setGuide('rules')}
          >
            <Icon name="info" size={22} />
          </button>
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
            <button
              type="button"
              className={styles.ghost}
              data-testid="retry-music"
              disabled={sending}
              onClick={() => send('retry')}
            >
              <Icon name="refresh-cw" size={18} />
              {t.retryMusic}
            </button>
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
            pending={table.pending}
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
            pending={table.pending}
            gap={turn.gap}
            pickedGap={turn.pickedGap}
            steal={turn.steal}
            clock={turn.clock}
            hostPlay={active.phone ? undefined : hostPlay}
            rowActions={rowActions}
          />
        ))}

      <footer className={styles.footer}>
        <SongControls
          status={music.status}
          guessing={guessing}
          setVolume={music.setVolume}
          setGuessVolume={music.setGuessVolume}
          canSeek={!paused}
          canRepeat={guessing && !paused}
          disabled={sending}
          onSeek={() => void send('seek')}
          onRepeat={() => void send('repeat-turn')}
        />
        {problem && (
          <span className={styles.footerProblem} role="alert" data-testid="next-problem">
            {t.gameErrors[problem]}
          </span>
        )}
        <div className={styles.controls}>
          <UndoButton undo={view.undo} paused={paused} className={styles.ghost} onProblem={setProblem} />
          <button
            type="button"
            className={styles.ghost}
            data-testid="pause-toggle"
            disabled={sending}
            onClick={() => void send(paused ? 'resume' : 'pause')}
          >
            <Icon name={paused ? 'play' : 'pause'} size={18} />
            {paused ? t.resume : t.pause}
          </button>
          <button
            type="button"
            className={styles.ghost}
            aria-label={t.playersButton}
            title={t.playersButton}
            data-testid="players-open"
            onClick={() => setDialog('players')}
          >
            <Icon name="users" size={18} />
          </button>
          <button
            type="button"
            className={styles.ghost}
            aria-label={t.settings}
            title={t.settings}
            data-testid="game-settings-open"
            onClick={() => setDialog('settings')}
          >
            <Icon name="settings" size={18} />
          </button>
          {guessing && !paused && (
            <button
              type="button"
              className={styles.ghost}
              data-testid="disable-song"
              disabled={sending}
              onClick={() => void send('disable-song')}
            >
              <Icon name="ban" size={18} />
              <span className={styles.twoLines}>
                {t.disableSong}
                <span className={styles.hint}>{t.disableSongHint}</span>
              </span>
            </button>
          )}
          {autoNext && (
            <button
              type="button"
              className={styles.ghost}
              aria-label={t.autoNextStop}
              title={t.autoNextStop}
              data-testid="auto-next-stop"
              disabled={sending}
              onClick={() => void send('stop-auto-next')}
            >
              <Icon name="pause" size={18} />
            </button>
          )}
          <button
            type="button"
            className={styles.next}
            data-testid="next-turn"
            disabled={!revealed || sending || paused}
            onClick={() => void send('next')}
          >
            {autoNext && (
              <span
                className={styles.nextFill}
                aria-hidden="true"
                data-testid="next-fill"
                style={{ transform: `scaleX(${1 - Math.min(1, autoNextLeft / autoNext.durationMs)})` }}
              />
            )}
            <span className={styles.nextText}>
              {revealed && finalTurn
                ? t.showResults
                : revealed && nextPlayer
                  ? t.nextPlayer(nextPlayer.name)
                  : t.nextAfterReveal}
              {autoNext && (
                <span className={styles.nextCount} data-testid="next-countdown">
                  za {secondsLeft(autoNextLeft)} s
                </span>
              )}
              {waitingForVerdict && <span className={styles.nextCount}>{t.nextWaiting}</span>}
            </span>
            <Icon name="chevron-right" size={18} strokeWidth={2.5} />
          </button>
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
      {dialog === 'players' && <PlayersDialog players={players} table={table} onClose={() => setDialog(null)} />}
      {dialog === 'settings' && (
        <SettingsDialog
          variant="game"
          settings={view.settings}
          music={music}
          paused={paused}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
};
