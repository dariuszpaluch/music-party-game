import { useState, type ReactNode } from 'react';

import {
  ANSWER_MAX_LENGTH,
  STEAL_COST,
  TRADE_COST,
  type PublicPlayer,
  type StealWindow,
  type TableView,
} from '../../../shared/game';
import { DICTIONARY } from '../../shared/i18n';
import { gapBounds } from '../../shared/timeline';
import styles from './HostPlayPanel.module.css';

const t = DICTIONARY.pl;

/** What the TV needs to let the host play the turn of a player without a phone. */
export type HostPlay = {
  /** Sends one step to `/api/host/game/host-play/<action>`. The turn id is added by the caller. */
  act: (action: string, body?: object) => void;
  busy: boolean;
};

/** The steps of the host's turn. The fourth (the check) is on the reveal screen. */
export type HostStep = 'place' | 'title' | 'steal';

/**
 * Which of the first three steps the turn is in.
 * @param pickedGap - The gap picked in the title step, or null.
 * @param steal - The steal window, or null before the lock-in.
 * @returns the step.
 */
export const hostStepOf = (pickedGap: number | null, steal: StealWindow | null): HostStep =>
  steal ? 'steal' : pickedGap === null ? 'place' : 'title';

const STEP_NUMBER: Record<HostStep, number> = { place: 1, title: 2, steal: 3 };

/**
 * "Krok N z 4" as a pill.
 * @param props - The number of the step.
 * @returns the pill.
 */
export const StepTag = ({ n }: { n: number }): ReactNode => (
  <span className={styles.step} data-testid="host-step">
    {t.hostStep(n)}
  </span>
);

/**
 * The host's panel under the timeline when the active player has no phone: "Krok N z 4" and the buttons of the step
 * (place the gap, answer, steal). The gap itself is picked on the timeline.
 * @param props - The active player, everyone at the table, the step, the gap shown on the timeline and the actions.
 * @returns the panel.
 */
export const HostPlayPanel = ({
  active,
  players,
  pending,
  step,
  gap,
  steal,
  hostPlay,
}: {
  active: PublicPlayer;
  players: PublicPlayer[];
  /** Late players (ids): they cannot steal yet. */
  pending: string[];
  step: HostStep;
  /** The gap the host picked (not confirmed in step 1), or null. */
  gap: number | null;
  steal: StealWindow | null;
  hostPlay: HostPlay;
}): ReactNode => {
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const { act, busy } = hostPlay;
  const { thief } = steal ?? { thief: null };
  const thiefPlayer = players.find(({ id }) => id === thief?.playerId);
  const stealers = players.filter(
    (player) => !player.phone && player.id !== active.id && player.tokens >= STEAL_COST && !pending.includes(player.id),
  );

  const answer = (mode: 'type' | 'voice'): void => act('lock-in', { gap, title, artist, mode });

  return (
    <section className={styles.panel} data-testid="host-play" data-step={step}>
      <StepTag n={STEP_NUMBER[step]} />
      {step === 'place' && (
        <>
          <span className={styles.lead}>
            {gap === null
              ? t.hostPlaceLead(active.name)
              : t.hostPlaceChosen(t.gapShort(gapBounds(active.timeline, gap)))}
          </span>
          <button
            type="button"
            className={styles.primary}
            data-testid="host-place-confirm"
            disabled={gap === null || busy}
            onClick={() => act('pick', { gap })}
          >
            {t.hostPlaceConfirm}
          </button>
        </>
      )}
      {step === 'title' && (
        <>
          <span className={styles.lead}>{t.hostTitleLead(active.name)}</span>
          <label className={styles.field}>
            <span>{t.titleLabel}</span>
            <input
              className={styles.input}
              data-testid="host-title"
              type="text"
              value={title}
              maxLength={ANSWER_MAX_LENGTH}
              autoComplete="off"
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
          <label className={styles.field}>
            <span>{t.artistLabel}</span>
            <input
              className={styles.input}
              data-testid="host-artist"
              type="text"
              value={artist}
              maxLength={ANSWER_MAX_LENGTH}
              autoComplete="off"
              onChange={(event) => setArtist(event.target.value)}
            />
          </label>
          <button
            type="button"
            className={styles.secondary}
            data-testid="host-voice"
            title={t.hostVoiceHint}
            disabled={busy}
            onClick={() => answer('voice')}
          >
            {t.hostVoice}
          </button>
          <button
            type="button"
            className={styles.primary}
            data-testid="host-next"
            disabled={busy}
            onClick={() => answer('type')}
          >
            {t.hostNext}
          </button>
        </>
      )}
      {step === 'steal' && (
        <>
          <span className={styles.lead}>
            {thiefPlayer && !thiefPlayer.phone && thief?.picking
              ? t.hostThiefPicking(thiefPlayer.name)
              : thief
                ? ''
                : t.hostStealLead}
          </span>
          {!thief &&
            stealers.map((player) => (
              <button
                key={player.id}
                type="button"
                className={styles.secondary}
                data-testid="host-steal-for"
                data-player-id={player.id}
                disabled={busy}
                onClick={() => act('steal/claim', { playerId: player.id })}
              >
                {t.hostStealFor(player.name)}
              </button>
            ))}
          {!thief?.picking && (
            <button
              type="button"
              className={styles.primary}
              data-testid="host-end-steal"
              disabled={busy}
              onClick={() => act('end-steal')}
            >
              {thief || (steal?.picks.length ?? 0) > 0 ? t.hostRevealCard : t.hostNobodySteals}
            </button>
          )}
        </>
      )}
    </section>
  );
};

/**
 * The host's buttons on the row of a player without a phone: "Kradnij" while the steal window is open and nobody has
 * pressed "Kradnę!" yet, and "3 → karta" with 3 tokens. A player with a phone does both on the phone.
 * @param props - The player, the table and the host actions.
 * @returns the buttons, or nothing.
 */
export const RowActions = ({
  player,
  table,
  hostPlay,
}: {
  player: PublicPlayer;
  table: TableView;
  hostPlay: HostPlay;
}): ReactNode => {
  const { turn, paused } = table;
  if (player.phone || paused) return null;
  const canSteal =
    turn.step === 'stealing' &&
    turn.steal !== null &&
    !turn.steal.thief &&
    player.id !== turn.playerId &&
    player.tokens >= STEAL_COST &&
    !table.pending.includes(player.id);
  // The active player has locked in: nothing on their timeline may change before the reveal
  const canTrade = player.tokens >= TRADE_COST && !(turn.step === 'stealing' && player.id === turn.playerId);
  if (!canSteal && !canTrade) return null;
  return (
    <span className={styles.rowActions}>
      {canSteal && (
        <button
          type="button"
          className={styles.rowAction}
          data-testid="row-steal"
          disabled={hostPlay.busy}
          onClick={() => hostPlay.act('steal/claim', { playerId: player.id })}
        >
          {t.rowSteal}
        </button>
      )}
      {canTrade && (
        <button
          type="button"
          className={styles.rowAction}
          data-testid="row-trade"
          title={t.rowTradeTitle}
          disabled={hostPlay.busy}
          onClick={() => hostPlay.act('trade', { playerId: player.id })}
        >
          {t.rowTrade}
        </button>
      )}
    </span>
  );
};
