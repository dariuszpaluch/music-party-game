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
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Input } from '../../ui/Input';
import { Tokens } from '../../ui/Tokens';
import styles from './HostPlayPanel.module.css';
import type { RowActionProps } from './PlayerList';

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

export const STEP_NUMBER: Record<HostStep, number> = { place: 1, title: 2, steal: 3 };

/**
 * "Krok N z 4" as a pill.
 * @param props - The number of the step.
 * @returns the pill.
 */
export const StepTag = ({ n }: { n: number }): ReactNode => (
  <Chip tone="yellow" solid size="sm" data-testid="host-step">
    {t.hostStep(n)}
  </Chip>
);

/**
 * The host's panel under the timeline when the active player has no phone: the buttons of the step (place the gap,
 * answer, steal). The gap itself is picked on the timeline; "Krok N z 4" is on the tile at the top.
 * @param props - The active player, everyone at the table, the step, the gap shown on the timeline, the seconds of
 * the title step and the actions.
 * @returns the panel.
 */
export const HostPlayPanel = ({
  active,
  players,
  pending,
  step,
  gap,
  steal,
  titleSeconds,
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
  /** The time limit of the title step, or undefined when no clock runs. */
  titleSeconds?: number;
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
      {step === 'place' && (
        <div className={styles.row}>
          <span className={styles.lead}>
            {gap === null ? (
              t.hostPlaceLead(active.name)
            ) : (
              <>
                {t.hostPlaceChosen} <b className={styles.gap}>{t.gapShort(gapBounds(active.timeline, gap))}</b>
              </>
            )}
          </span>
          <Button
            variant="primary"
            size="xl"
            iconRight="chevron-right"
            data-testid="host-place-confirm"
            disabled={gap === null || busy}
            onClick={() => act('pick', { gap })}
          >
            {t.hostPlaceConfirm}
          </Button>
        </div>
      )}
      {step === 'title' && (
        <>
          <div className={styles.row}>
            <Chip tone="yellow">
              <Tokens count={1} max={1} size="md" lang="pl" />
              {t.hostTitleBonus}
            </Chip>
            <span className={styles.hint}>{t.hostTitleLead(active.name, titleSeconds)}</span>
          </div>
          <div className={styles.fields}>
            <Input
              className={styles.titleField}
              tone="panel"
              label={t.titleLabel}
              data-testid="host-title"
              type="text"
              value={title}
              maxLength={ANSWER_MAX_LENGTH}
              autoComplete="off"
              onChange={(event) => setTitle(event.target.value)}
            />
            <Input
              className={styles.artistField}
              tone="panel"
              label={t.artistLabel}
              data-testid="host-artist"
              type="text"
              value={artist}
              maxLength={ANSWER_MAX_LENGTH}
              autoComplete="off"
              onChange={(event) => setArtist(event.target.value)}
            />
            <Button
              variant="gold"
              size="xl"
              icon="mic"
              data-testid="host-voice"
              title={t.hostVoiceHint}
              disabled={busy}
              onClick={() => answer('voice')}
            >
              {t.hostVoice}
            </Button>
            <Button
              variant="primary"
              size="xl"
              iconRight="chevron-right"
              data-testid="host-next"
              disabled={busy}
              onClick={() => answer('type')}
            >
              {t.hostNext}
            </Button>
          </div>
        </>
      )}
      {step === 'steal' && (
        <div className={styles.row}>
          {thiefPlayer && (
            <Avatar
              avatar={thiefPlayer.avatar}
              name={thiefPlayer.name}
              color={thiefPlayer.color}
              size={40}
              ring="steal"
              ringGap="var(--surface)"
              ringWidth={2}
              gapWidth={3}
            />
          )}
          <span className={styles.lead}>
            {thiefPlayer && !thiefPlayer.phone && thief?.picking
              ? t.hostThiefPicking(thiefPlayer.name)
              : thief
                ? ''
                : t.hostStealLead}
          </span>
          {!thief &&
            stealers.map((player) => (
              <Button
                key={player.id}
                variant="steal"
                size="xl"
                data-testid="host-steal-for"
                data-player-id={player.id}
                disabled={busy}
                onClick={() => act('steal/claim', { playerId: player.id })}
              >
                {t.hostStealFor(player.name)}
              </Button>
            ))}
          {!thief?.picking && (
            <Button
              variant={thief || (steal?.picks.length ?? 0) > 0 ? 'primary' : 'secondary'}
              size="xl"
              data-testid="host-end-steal"
              disabled={busy}
              onClick={() => act('end-steal')}
            >
              {thief || (steal?.picks.length ?? 0) > 0 ? t.hostRevealCard : t.hostNobodySteals}
            </Button>
          )}
        </div>
      )}
    </section>
  );
};

/**
 * The host's buttons on the row of a player without a phone: "Kradnij" while the steal window is open and nobody has
 * pressed "Kradnę!" yet, and "3 → karta" with 3 tokens. A player with a phone does both on the phone.
 * @param player - The player of the row.
 * @param table - The table.
 * @param hostPlay - The host actions.
 * @returns the props of the row's buttons (none for a player with a phone).
 */
export const rowActionsOf = (player: PublicPlayer, table: TableView, hostPlay: HostPlay): RowActionProps => {
  const { turn, paused } = table;
  if (player.phone || paused) return {};
  const canSteal =
    turn.step === 'stealing' &&
    turn.steal !== null &&
    !turn.steal.thief &&
    player.id !== turn.playerId &&
    player.tokens >= STEAL_COST &&
    !table.pending.includes(player.id);
  // The active player has locked in: nothing on their timeline may change before the reveal
  const canTrade = player.tokens >= TRADE_COST && !(turn.step === 'stealing' && player.id === turn.playerId);
  return {
    stealAction: canSteal ? 'can' : undefined,
    onSteal: () => hostPlay.act('steal/claim', { playerId: player.id }),
    onSwap: canTrade ? () => hostPlay.act('trade', { playerId: player.id }) : undefined,
    busy: hostPlay.busy,
  };
};
