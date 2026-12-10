import { useEffect, useRef, type ReactNode } from 'react';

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
import { Icon } from '../shared/Icon';
import { PlayerAvatar } from '../shared/PlayerAvatar';
import { gapBounds, yearColor } from '../shared/timeline';
import styles from './TitleSheet.module.css';
import { TurnClock } from './TurnClock';

/** The card next to the picked gap, or a dashed frame at the end of the timeline. */
const Neighbour = ({ card, edge }: { card: PublicCard | undefined; edge: string }): ReactNode =>
  card ? (
    <div className={styles.neighbour} style={{ background: yearColor(card.year) }} data-testid="sheet-neighbour">
      <span className={styles.neighbourArtist}>{card.artist}</span>
      <span className={styles.neighbourYear}>{card.year}</span>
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
        <button type="button" className={styles.back} data-testid="sheet-back" onClick={onBack}>
          <Icon name="arrow-left" size={20} />
          {t.changeGap}
        </button>
        <span className={styles.who}>
          <PlayerAvatar avatar={avatar} className={styles.whoAvatar} />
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
      <div role="group" aria-label={t.answerModeGroup} className={styles.modes}>
        {ANSWER_MODES.map((option) => (
          <button
            key={option}
            type="button"
            className={styles.mode}
            aria-pressed={mode === option}
            data-testid={`mode-${option}`}
            disabled={locked}
            onClick={() => onMode(option)}
          >
            <Icon name={option === 'type' ? 'keyboard' : 'mic'} size={18} />
            {t.sheetModes[option]}
          </button>
        ))}
      </div>
      {tokens < MAX_TOKENS && (
        <div className={styles.bonus}>
          <span className={styles.coin} />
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
          <p className={styles.voiceText}>
            <b>{t.voiceSay}</b> {t.voiceHear}
          </p>
        </div>
      ) : (
        <div className={styles.fields}>
          <label className={styles.field}>
            {t.titleLabel}
            <input
              data-testid="answer-title"
              className={styles.input}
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
          </label>
          <label className={styles.field}>
            {t.artistLabel}
            <input
              data-testid="answer-artist"
              className={styles.input}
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
          </label>
        </div>
      )}
      <div className={styles.actions}>
        {problem && (
          <p className={styles.problem} role="alert" data-testid="lock-in-problem">
            {problem}
          </p>
        )}
        <button type="button" className={styles.lockIn} data-testid="lock-in" disabled={locked} onClick={onLockIn}>
          {sending ? t.lockInSending : t.lockIn}
        </button>
      </div>
    </dialog>
  );
};
