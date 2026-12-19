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
import { positionBounds } from '../../shared/timeline';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Input } from '../../ui/Input';
import { Tokens } from '../../ui/Tokens';
import styles from './HostPlayPanel.module.css';
import type { RowActionProps } from './PlayerList';

const t = DICTIONARY.pl;

export type HostPlay = {
  /** The turn id is added by the caller. */
  act: (action: string, body?: object) => void;
  busy: boolean;
};

export type HostStep = 'place' | 'answerStep' | 'steal';

export const hostStepOf = (confirmedSelection: number | null, steal: StealWindow | null): HostStep => {
  if (steal) {
    return 'steal';
  }

  return confirmedSelection === null ? 'place' : 'answerStep';
};

export const STEP_NUMBER: Record<HostStep, number> = { place: 1, answerStep: 2, steal: 3 };

const stealLeadOf = (thiefPlayer: PublicPlayer | undefined, thief: StealWindow['thief'] | null): string => {
  if (thiefPlayer && !thiefPlayer.phone && thief?.selecting) {
    return t.hostThiefSelecting(thiefPlayer.name);
  }

  return thief ? '' : t.hostStealLead;
};

export const StepTag = ({ n }: { n: number }): ReactNode => (
  <Chip tone="yellow" solid size="sm" data-testid="host-step">
    {t.hostStep(n)}
  </Chip>
);

export const HostPlayPanel = ({
  active,
  players,
  turnSkip,
  step,
  position,
  steal,
  answerStepSeconds,
  hostPlay,
}: {
  active: PublicPlayer;
  players: PublicPlayer[];
  /** Players with a Turn skip (ids): they cannot steal yet. */
  turnSkip: string[];
  step: HostStep;
  /** The host's Selection (not confirmed in step 1), or null. */
  position: number | null;
  steal: StealWindow | null;
  answerStepSeconds?: number;
  hostPlay: HostPlay;
}): ReactNode => {
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const { act, busy } = hostPlay;
  const { thief } = steal ?? { thief: null };
  const thiefPlayer = players.find(({ id }) => id === thief?.playerId);
  const stealLead = stealLeadOf(thiefPlayer, thief);
  const playersWhoCanSteal = players.filter(
    (player) =>
      !player.phone && player.id !== active.id && player.tokens >= STEAL_COST && !turnSkip.includes(player.id),
  );

  const answer = (mode: 'type' | 'voice'): void => act('answer', { position, title, artist, mode });

  return (
    <section className={styles.panel} data-testid="host-play" data-step={step}>
      {step === 'place' && (
        <div className={styles.row}>
          <span className={styles.lead}>
            {position === null ? (
              t.hostPlaceLead(active.name)
            ) : (
              <>
                {t.hostPlaceChosen}{' '}
                <b className={styles.position}>{t.positionShort(positionBounds(active.timeline, position))}</b>
              </>
            )}
          </span>
          <Button
            variant="primary"
            size="xl"
            iconRight="chevron-right"
            data-testid="host-place-confirm"
            disabled={position === null || busy}
            onClick={() => act('confirm', { position })}
          >
            {t.hostPlaceConfirm}
          </Button>
        </div>
      )}
      {step === 'answerStep' && (
        <>
          <div className={styles.row}>
            <Chip tone="yellow">
              <Tokens count={1} max={1} size="md" lang="pl" />
              {t.hostTitleBonus}
            </Chip>
            <span className={styles.hint}>{t.hostAnswerStepLead(active.name, answerStepSeconds)}</span>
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
          <span className={styles.lead}>{stealLead}</span>
          {!thief &&
            playersWhoCanSteal.map((player) => (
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
          {!thief?.selecting && (
            <Button
              variant={thief || (steal?.confirmedSelections.length ?? 0) > 0 ? 'primary' : 'secondary'}
              size="xl"
              data-testid="host-end-steal"
              disabled={busy}
              onClick={() => act('end-steal')}
            >
              {thief || (steal?.confirmedSelections.length ?? 0) > 0 ? t.hostRevealCard : t.hostNobodySteals}
            </Button>
          )}
        </div>
      )}
    </section>
  );
};

export const rowActionsOf = (player: PublicPlayer, table: TableView, hostPlay: HostPlay): RowActionProps => {
  const { turn, paused } = table;

  if (player.phone || paused) {
    return {};
  }

  const canSteal =
    turn.step === 'stealing' &&
    turn.steal !== null &&
    !turn.steal.thief &&
    player.id !== turn.playerId &&
    player.tokens >= STEAL_COST &&
    !table.turnSkip.includes(player.id);
  const canTrade = player.tokens >= TRADE_COST && !(turn.step === 'stealing' && player.id === turn.playerId);

  return {
    stealAction: canSteal ? 'can' : undefined,
    onSteal: () => hostPlay.act('steal/claim', { playerId: player.id }),
    onSwap: canTrade ? () => hostPlay.act('trade', { playerId: player.id }) : undefined,
    busy: hostPlay.busy,
  };
};
