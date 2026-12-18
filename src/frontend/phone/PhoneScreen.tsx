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
  const phase = view && !('removed' in view) ? view.phase : undefined;
  useEffect(() => {
    if (phase && phase !== 'playing') {
      clearDraft();
    }
  }, [phase]);
  const inGame = !!view && !('removed' in view) && !!view.table && view.phase !== 'ended';
  const removed = !!view && 'removed' in view;
  useEffect(() => {
    if (inGame || removed) {
      setRules(false);
    }
  }, [inGame, removed]);

  const joined = (next: Seat): void => {
    saveSeat(next);
    setCookieToken(next.token);
    setSeat(next);
  };

  const screen = (): ReactNode => {
    if (rules && !inGame) {
      return (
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
          langSwitch={!rules && (!seat || (!!view && !('removed' in view) && !view.table))}
          onInfo={seat && view && !('removed' in view) ? () => setRules(true) : undefined}
        />
      )}
      {screen()}
    </div>
  );
};
