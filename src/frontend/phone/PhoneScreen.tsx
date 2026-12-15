import { useCallback, useEffect, useState, type ReactNode } from 'react';

import { DEFAULT_SETTINGS, DEFAULT_TARGET, type PlayerView, type RemovedView, type Seat } from '../../shared/game';
import { DICTIONARY, useLang } from '../shared/i18n';
import { useFullscreen } from '../shared/useFullscreen';
import { useViewStream } from '../shared/useViewStream';
import { PhoneHeader } from '../ui/PhoneHeader';
import { seatExists } from './api';
import { clearDraft } from './draft';
import { FullscreenCard, useFullscreenLeft } from './FullscreenCard';
import { JoinForm } from './JoinForm';
import { PhoneEnd } from './PhoneEnd';
import { PhoneGame } from './PhoneGame';
import { PhoneLobby } from './PhoneLobby';
import { PhoneRemoved } from './PhoneRemoved';
import { PhoneRules } from './PhoneRules';
import styles from './PhoneScreen.module.css';
import { readSeat, saveSeat } from './seat';

/**
 * The phone: the join form, then the player's own screen, live from the server.
 * @returns the screen.
 */
export const PhoneScreen = (): ReactNode => {
  const [lang, setLang] = useLang();
  const t = DICTIONARY[lang];
  const [rules, setRules] = useState(false);
  const fullscreen = useFullscreen();
  const fullscreenLeft = useFullscreenLeft(fullscreen.active);
  const [seat, setSeat] = useState<Seat | undefined>(readSeat);
  const forgetSeat = useCallback(() => {
    saveSeat(undefined);
    setSeat(undefined);
  }, []);
  // The server refuses the stream of a seat it does not know: show the join form again
  const checkSeat = useCallback(() => {
    if (seat) void seatExists(seat.token).then((exists) => exists || forgetSeat());
  }, [seat, forgetSeat]);
  const { view } = useViewStream<PlayerView | RemovedView>(
    seat ? `/api/player/events?token=${encodeURIComponent(seat.token)}` : null,
    checkSeat,
  );
  // The draft is keyed by round and player: it would show an old gap in the next game ("play again")
  const phase = view && !('removed' in view) ? view.phase : undefined;
  useEffect(() => {
    if (phase && phase !== 'playing') clearDraft();
  }, [phase]);
  // During the game the phone has no header: "me" is on top of the game screens
  const inGame = !!view && !('removed' in view) && !!view.table && view.phase !== 'ended';
  const removed = !!view && 'removed' in view;
  // The rules of the lobby must not come back over the end or the removed screen
  useEffect(() => {
    if (inGame || removed) setRules(false);
  }, [inGame, removed]);
  const joined = (next: Seat): void => {
    saveSeat(next);
    setSeat(next);
  };

  return (
    <div className={styles.phone}>
      {!inGame && (
        <PhoneHeader
          lang={lang}
          onLangChange={setLang}
          compact={!seat}
          // Only the join form and the lobby; the end and removed screens and the rules keep the chosen language
          langSwitch={!rules && (!seat || (!!view && !('removed' in view) && !view.table))}
          onInfo={seat && view && !('removed' in view) ? () => setRules(true) : undefined}
        />
      )}
      {rules && !inGame ? (
        // The phone gets neither the times nor the target of the lobby: the defaults, and the real target once the game runs
        <PhoneRules
          lang={lang}
          times={DEFAULT_SETTINGS.times}
          target={view && !('removed' in view) && view.table ? view.table.target : DEFAULT_TARGET}
          title={t.rulesTitle}
          backLabel={t.rulesBack}
          onBack={() => setRules(false)}
        />
      ) : !seat ? (
        <>
          {fullscreen.supported && !fullscreen.active && !fullscreenLeft && (
            <FullscreenCard texts={t} onEnable={fullscreen.toggle} />
          )}
          <JoinForm t={t} onJoined={joined} />
        </>
      ) : view && 'removed' in view ? (
        // The seat is gone on the server: "Dołącz ponownie" forgets it and shows the join form
        <PhoneRemoved t={t} onRejoin={forgetSeat} />
      ) : view?.phase === 'ended' && view.table && view.standings ? (
        <PhoneEnd t={t} view={view} table={view.table} standings={view.standings} />
      ) : view?.table ? (
        <PhoneGame t={t} view={{ ...view, table: view.table }} token={seat.token} />
      ) : view ? (
        <PhoneLobby t={t} view={view} />
      ) : (
        <p className={styles.connecting}>{t.connecting}</p>
      )}
    </div>
  );
};
