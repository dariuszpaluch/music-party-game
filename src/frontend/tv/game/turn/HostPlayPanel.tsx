import { useState, type ReactNode } from 'react';

import {
  ANSWER_MAX_LENGTH,
  type PlacingTurnView,
  type PlayerWithSpends,
  type PublicPlayer,
  type StealingTurnView,
  type StealWindow,
} from '../../../../shared/game';
import type { HostActionGroup, HostActions } from '../../../hostControls/useHostActions';
import type { Dictionary } from '../../../shared/i18n';
import { positionBounds } from '../../../shared/timeline';
import { Avatar } from '../../../ui/Avatar';
import { Button } from '../../../ui/Button';
import { Chip } from '../../../ui/Chip';
import { Input } from '../../../ui/Input';
import { Tokens } from '../../../ui/Tokens';
import { useTvText } from '../../tvLang';
import type { RowActionProps } from '../PlayerList';
import styles from './HostPlayPanel.module.css';

export type HostPlay = Pick<HostActionGroup<'tv'>, 'actions' | 'can' | 'sending'>;

export type HostStep = 'place' | 'answerStep' | 'steal';

export const hostStepOf = (turn: PlacingTurnView | StealingTurnView): HostStep => {
  if (turn.step === 'stealing') {
    return 'steal';
  }

  return turn.confirmedSelection === null ? 'place' : 'answerStep';
};

const stealLeadOf = (
  t: Dictionary,
  thiefPlayer: PublicPlayer | undefined,
  thief: StealWindow['thief'] | null,
): string => {
  if (thiefPlayer && !thiefPlayer.phone && thief?.selecting) {
    return t.hostThiefSelecting(thiefPlayer.name);
  }

  return thief ? '' : t.hostStealLead;
};

export const HostPlayPanel = ({
  active,
  players,
  step,
  position,
  steal,
  answerStepSeconds,
  hostPlay,
}: {
  active: PublicPlayer;
  players: PlayerWithSpends[];
  step: HostStep;
  /** The host's Selection (not confirmed in step 1), or null. */
  position: number | null;
  steal: StealWindow | null;
  answerStepSeconds?: number;
  hostPlay: HostPlay;
}): ReactNode => {
  const t = useTvText();
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const { actions, can, sending } = hostPlay;
  const { thief } = steal ?? { thief: null };
  const thiefPlayer = players.find(({ id }) => id === thief?.playerId);
  const stealLead = stealLeadOf(t, thiefPlayer, thief);
  const playersWhoCanSteal = players.filter((player) => !player.phone && player.canSteal);

  const answer = (mode: 'type' | 'voice'): void => {
    if (position !== null) {
      void actions.hostAnswer({ position, title, artist, mode });
    }
  };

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
            disabled={position === null || sending || !can.hostConfirm}
            onClick={() => position !== null && void actions.hostConfirm({ position })}
          >
            {t.hostPlaceConfirm}
          </Button>
        </div>
      )}
      {step === 'answerStep' && (
        <>
          <div className={styles.row}>
            <Chip tone="yellow">
              <Tokens count={1} max={1} size="md" lang={t.lang} />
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
              disabled={sending || !can.hostAnswer}
              onClick={() => answer('voice')}
            >
              {t.hostVoice}
            </Button>
            <Button
              variant="primary"
              size="xl"
              iconRight="chevron-right"
              data-testid="host-next"
              disabled={sending || !can.hostAnswer}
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
          {playersWhoCanSteal.map((player) => (
            <Button
              key={player.id}
              variant="steal"
              size="xl"
              data-testid="host-steal-for"
              data-player-id={player.id}
              disabled={sending || !can.hostClaimSteal}
              onClick={() => void actions.hostClaimSteal({ playerId: player.id })}
            >
              {t.hostStealFor(player.name)}
            </Button>
          ))}
          {!thief?.selecting && (
            <Button
              variant={thief || (steal?.confirmedSelections.length ?? 0) > 0 ? 'primary' : 'secondary'}
              size="xl"
              data-testid="host-end-steal"
              disabled={sending || !can.hostCloseStealWindow}
              onClick={() => void actions.hostCloseStealWindow()}
            >
              {thief || (steal?.confirmedSelections.length ?? 0) > 0 ? t.hostRevealCard : t.hostNobodySteals}
            </Button>
          )}
        </div>
      )}
    </section>
  );
};

/** The host acts on the row of a Phoneless player only. */
export const rowActionsOf = (
  player: PlayerWithSpends,
  { actions, sending }: { actions: Pick<HostActions<'tv'>, 'hostClaimSteal' | 'hostTrade'>; sending: boolean },
): RowActionProps =>
  player.phone
    ? {}
    : {
        stealAction: player.canSteal ? 'can' : undefined,
        onSteal: () => void actions.hostClaimSteal({ playerId: player.id }),
        onSwap: player.canTrade ? () => void actions.hostTrade({ playerId: player.id }) : undefined,
        busy: sending,
      };
