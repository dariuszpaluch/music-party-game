import { useCallback, useEffect, useState, type ReactNode } from 'react';

import { DEFAULT_SETTINGS, DEFAULT_TARGET, type PlayerView, type RemovedView, type Seat } from '../../shared/game';
import { DICTIONARY, useLang } from '../shared/i18n';
import { useFullscreen } from '../shared/useFullscreen';
import { useViewStream } from '../shared/useViewStream';
import { PhoneHeader } from '../ui/PhoneHeader';
import { openSession, seatExists } from './api';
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

/** Wait before the session is asked for again after a network failure. */
const SESSION_RETRY_MS = 2_000;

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
  // The stream's cookie is set from the token in localStorage: after a reload, and again when the stream was refused
  const [cookieToken, setCookieToken] = useState<string>();
  const checkSeat = useCallback(() => {
    if (!seat) {
      return;
    }

    void seatExists(seat.token).then((exists) => (exists ? setCookieToken(undefined) : forgetSeat()));
  }, [seat, forgetSeat]);
  useEffect(() => {
    if (!seat || cookieToken === seat.token) {
      return undefined;
    }

    let retry: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    const open = (): void => {
      void openSession(seat.token).then((result) => {
        if (stopped) {
          return;
        }

        if (result === 'ok') {
          setCookieToken(seat.token);
        } else if (result === 'gone') {
          forgetSeat();
        } else {
          retry = setTimeout(open, SESSION_RETRY_MS);
        }
      });
    };

    open();

    return () => {
      stopped = true;
      clearTimeout(retry);
    };
  }, [seat, cookieToken, forgetSeat]);
  const { view } = useViewStream<PlayerView | RemovedView>(
    seat && cookieToken === seat.token ? '/api/player/events' : null,
    checkSeat,
  );
  // The draft is keyed by round and player: it would show an old gap in the next game ("play again")
  const phase = view && !('removed' in view) ? view.phase : undefined;
  useEffect(() => {
    if (phase && phase !== 'playing') {
      clearDraft();
    }
  }, [phase]);
  // During the game the phone has no header: "me" is on top of the game screens
  const inGame = !!view && !('removed' in view) && !!view.table && view.phase !== 'ended';
  const removed = !!view && 'removed' in view;
  // The rules of the lobby must not come back over the end or the removed screen
  useEffect(() => {
    if (inGame || removed) {
      setRules(false);
    }
  }, [inGame, removed]);

  const joined = (next: Seat): void => {
    saveSeat(next);
    // The join answer set the cookie
    setCookieToken(next.token);
    setSeat(next);
  };

  const screen = (): ReactNode => {
    if (rules && !inGame) {
      return (
        // The phone gets neither the times nor the target of the lobby: the defaults, and the real target once the game runs
        <PhoneRules
          lang={lang}
          times={DEFAULT_SETTINGS.times}
          target={view && !('removed' in view) && view.table ? view.table.target : DEFAULT_TARGET}
          title={t.rulesTitle}
          backLabel={t.rulesBack}
          onBack={() => setRules(false)}
        />
      );
    }

    if (!seat) {
      return (
        <>
          {fullscreen.supported && !fullscreen.active && !fullscreenLeft && (
            <FullscreenCard texts={t} onEnable={fullscreen.toggle} />
          )}
          <JoinForm t={t} onJoined={joined} />
        </>
      );
    }

    if (view && 'removed' in view) {
      // The seat is gone on the server: "Dołącz ponownie" forgets it and shows the join form
      return <PhoneRemoved t={t} onRejoin={forgetSeat} />;
    }

    if (view?.phase === 'ended' && view.table && view.standings) {
      return <PhoneEnd t={t} view={view} table={view.table} standings={view.standings} />;
    }

    if (view?.table) {
      return <PhoneGame t={t} view={{ ...view, table: view.table }} token={seat.token} />;
    }

    return view ? <PhoneLobby t={t} view={view} /> : <p className={styles.connecting}>{t.connecting}</p>;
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
      {screen()}
    </div>
  );
};
