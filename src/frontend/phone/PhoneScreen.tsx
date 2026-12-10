import { useCallback, useEffect, useState, type ReactNode } from 'react';

import { DEFAULT_SETTINGS, DEFAULT_TARGET, type PlayerView, type RemovedView, type Seat } from '../../shared/game';
import { Brand } from '../shared/Brand';
import { DICTIONARY, useLang } from '../shared/i18n';
import { Icon } from '../shared/Icon';
import { useFullscreen } from '../shared/useFullscreen';
import { useViewStream } from '../shared/useViewStream';
import { seatExists } from './api';
import { clearDraft } from './draft';
import { FullscreenCard } from './FullscreenCard';
import { JoinForm } from './JoinForm';
import { LangSwitch } from './LangSwitch';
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
  const joined = (next: Seat): void => {
    saveSeat(next);
    setSeat(next);
  };

  return (
    <div className={styles.phone}>
      <header className={styles.header}>
        <Brand />
        <div className={styles.headerEnd}>
          {seat && view && !('removed' in view) && (
            <button
              type="button"
              className={styles.info}
              aria-label={t.rulesOpen}
              data-testid="rules-open"
              onClick={() => setRules(true)}
            >
              <Icon name="info" size={20} />
            </button>
          )}
          {fullscreen.supported && (
            <button
              type="button"
              className={fullscreen.active ? `${styles.info} ${styles.infoOn}` : styles.info}
              aria-label={t.fullscreen}
              aria-pressed={fullscreen.active}
              data-testid="fullscreen-toggle"
              onClick={fullscreen.toggle}
            >
              <Icon name={fullscreen.active ? 'minimize' : 'maximize'} size={18} />
            </button>
          )}
          <LangSwitch lang={lang} onChange={setLang} label={t.langGroup} />
        </div>
      </header>
      {rules ? (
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
          {fullscreen.supported && !fullscreen.active && <FullscreenCard texts={t} onEnable={fullscreen.toggle} />}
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
