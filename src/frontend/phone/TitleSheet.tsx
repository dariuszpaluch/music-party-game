import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';

import type { AvatarId } from '../../shared/avatars';
import {
  ANSWER_MAX_LENGTH,
  ANSWER_MODES,
  MAX_TOKENS,
  type AnswerMode,
  type ClockView,
  type PublicCard,
} from '../../shared/game';
import type { Dictionary } from '../shared/i18n';
import { gapBounds } from '../shared/timeline';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Input } from '../ui/Input';
import { Record } from '../ui/Record';
import { Segmented } from '../ui/Segmented';
import { YearFill } from '../ui/SongCard';
import styles from './TitleSheet.module.css';
import { TurnClock } from './TurnClock';

/** The bars of the voice screen's wave: each starts at its own moment. */
const WAVE = [0, 1, 2, 3, 4, 5, 6, 7, 8];

/** The card next to the picked gap, or a dashed frame at the end of the timeline. */
const Neighbour = ({ card, edge }: { card: PublicCard | undefined; edge: string }): ReactNode =>
  card ? (
    <div className={styles.neighbour} data-testid="sheet-neighbour">
      <span className={styles.neighbourArtist}>{card.artist}</span>
      <span className={styles.neighbourYear}>{card.year}</span>
      <YearFill year={card.year} radius={12} className={styles.yearFill} />
    </div>
  ) : (
    <div className={styles.edge}>{edge}</div>
  );

type TitleSheetProps = {
  t: Dictionary;
  /** My timeline, to show the neighbours of the picked gap. */
  timeline: PublicCard[];
  gap: number;
  clock: ClockView | null;
  avatar: AvatarId;
  name: string;
  /** My colour, for my picture when it has no ring. */
  color: string;
  tokens: number;
  /** How I give the title: typed in the fields or said out loud (the microphone screen). */
  mode: AnswerMode;
  onMode: (mode: AnswerMode) => void;
  title: string;
  artist: string;
  onTitle: (value: string) => void;
  onArtist: (value: string) => void;
  /** The game is paused or the lock-in is on its way: nothing can be typed or sent. */
  locked: boolean;
  sending: boolean;
  /** Why the lock-in was refused, as text. */
  problem: string | null;
  /** "Zmień miejsce": back to the timeline. The title clock keeps running. */
  onBack: () => void;
  onLockIn: () => void;
};

/**
 * The full-screen sheet after a tap on a gap (docs/mockups/Phone-Turn-B-Sheet.dc.html): my pick between its neighbours,
 * the title and artist fields and the countdown. "Zatwierdź" locks in with or without an answer. A native `<dialog>`, so
 * focus stays inside and the back gesture or Esc is "Zmień miejsce". The switch "Wpiszę | Powiem na głos" picks the fields
 * or the microphone screen (a cue to say it out loud; the host judges what was said).
 * @param props - See `TitleSheetProps`.
 * @returns the sheet.
 */
export const TitleSheet = ({
  t,
  timeline,
  gap,
  clock,
  avatar,
  name,
  color,
  tokens,
  mode,
  onMode,
  title,
  artist,
  onTitle,
  onArtist,
  locked,
  sending,
  problem,
  onBack,
  onLockIn,
}: TitleSheetProps): ReactNode => {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    // Strict mode runs effects twice: opening an open dialog throws
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog ref={ref} className={styles.sheet} aria-labelledby="sheet-title" data-testid="title-sheet" onClose={onBack}>
      <div className={styles.head}>
        <Button variant="ghost" icon="chevron-left" data-testid="sheet-back" onClick={onBack}>
          {t.changeGap}
        </Button>
        <span className={styles.who}>
          <Avatar avatar={avatar} name={name} color={color} size={24} />
          {name}
        </span>
      </div>
      {clock?.name === 'title' && <TurnClock t={t} clock={clock} />}
      <div className={styles.pick}>
        <span className={styles.kicker}>{t.yourPick}</span>
        <h2 id="sheet-title" className={styles.gapLabel} data-testid="sheet-gap">
          {t.gapShort(gapBounds(timeline, gap))}
        </h2>
        <div className={styles.cards}>
          <Neighbour card={timeline[gap - 1]} edge={t.earlier} />
          <div className={styles.mystery}>
            <span className={styles.question}>?</span>
            <span className={styles.thisSong}>{t.thisSong}</span>
          </div>
          <Neighbour card={timeline[gap]} edge={t.later} />
        </div>
      </div>
      <Segmented
        options={ANSWER_MODES.map((option) => ({
          value: option,
          label: t.sheetModes[option],
          icon: option === 'type' ? 'keyboard' : 'mic',
        }))}
        value={mode}
        onChange={onMode}
        aria-label={t.answerModeGroup}
        shape="rounded"
        size="lg"
        full
        disabled={locked}
      />
      {tokens < MAX_TOKENS && (
        <div className={styles.bonus}>
          <Record size={30} tone="gold" spin={false} />
          <span className={styles.bonusText}>
            <b>{t.sheetBonus}</b>
            {mode === 'voice' && <span>{t.sheetBonusVoice}</span>}
          </span>
        </div>
      )}
      {mode === 'voice' ? (
        <div className={styles.voice} data-testid="voice-screen">
          <span className={styles.mic}>
            <Icon name="mic" size={38} strokeWidth={2.2} />
          </span>
          <span className={styles.wave} aria-hidden="true">
            {WAVE.map((k) => (
              <span key={k} style={{ '--k': k } as CSSProperties} />
            ))}
          </span>
          <p className={styles.voiceText}>
            <b>{t.voiceSay}</b> {t.voiceHear}
          </p>
        </div>
      ) : (
        <div className={styles.fields}>
          <Input
            data-testid="answer-title"
            label={t.titleLabel}
            type="text"
            value={title}
            maxLength={ANSWER_MAX_LENGTH}
            placeholder={t.optional}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            disabled={locked}
            enterKeyHint="next"
            onChange={(event) => onTitle(event.target.value)}
          />
          <Input
            data-testid="answer-artist"
            label={t.artistLabel}
            type="text"
            value={artist}
            maxLength={ANSWER_MAX_LENGTH}
            placeholder={t.optional}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            disabled={locked}
            enterKeyHint="done"
            onChange={(event) => onArtist(event.target.value)}
          />
        </div>
      )}
      <div className={styles.actions}>
        {problem && (
          <p className={styles.problem} role="alert" data-testid="lock-in-problem">
            {problem}
          </p>
        )}
        <Button variant="primary" size="xl" full data-testid="lock-in" disabled={locked} onClick={onLockIn}>
          {sending ? t.lockInSending : t.lockIn}
        </Button>
      </div>
    </dialog>
  );
};
