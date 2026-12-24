import { useCallback, useEffect, useState, type ReactNode } from 'react';

import {
  DEFAULT_SETTINGS,
  DEFAULT_TARGET,
  type PlayerView,
  type RemovedView,
  type JoinedPlayer,
} from '../../shared/game';
import { DICTIONARY, useLang } from '../shared/i18n';
import { useFullscreen } from '../shared/useFullscreen';
import { useViewStream } from '../shared/useViewStream';
import { PhoneHeader } from '../ui/PhoneHeader';
import { openSession, playerExists } from './api';
import { clearDraft } from './draft';
import { PhoneEnd } from './end/PhoneEnd';
import { FullscreenCard, useFullscreenLeft } from './lobby/FullscreenCard';
import { JoinForm } from './lobby/JoinForm';
import { PhoneLobby } from './lobby/PhoneLobby';
import { PhoneRemoved } from './lobby/PhoneRemoved';
import { PhoneGame } from './PhoneGame';
import { PhoneRules } from './PhoneRules';
import styles from './PhoneScreen.module.css';
import { readPlayerKey, savePlayerKey } from './playerKey';
import { PlayerKeyContext } from './usePlayerActions';

const SESSION_RETRY_MS = 2_000;

export const PhoneScreen = (): ReactNode => {
  const [lang, setLang] = useLang();
  const t = DICTIONARY[lang];
  const [rules, setRules] = useState(false);
  const fullscreen = useFullscreen();
  const fullscreenLeft = useFullscreenLeft(fullscreen.active);
  const [joinedPlayer, setJoinedPlayer] = useState<JoinedPlayer | undefined>(readPlayerKey);
  const forgetPlayerKey = useCallback(() => {
    savePlayerKey(undefined);
    setJoinedPlayer(undefined);
  }, []);
  const [cookiePlayerKey, setCookiePlayerKey] = useState<string>();
  const checkPlayer = useCallback(() => {
    if (!joinedPlayer) {
      return;
    }

    void playerExists(joinedPlayer.playerKey).then((exists) =>
      exists ? setCookiePlayerKey(undefined) : forgetPlayerKey(),
    );
  }, [joinedPlayer, forgetPlayerKey]);
  useEffect(() => {
    if (!joinedPlayer || cookiePlayerKey === joinedPlayer.playerKey) {
      return undefined;
    }

    let retry: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    const open = (): void => {
      void openSession(joinedPlayer.playerKey).then((result) => {
        if (stopped) {
          return;
        }

        if (result === 'ok') {
          setCookiePlayerKey(joinedPlayer.playerKey);
        } else if (result === 'gone') {
          forgetPlayerKey();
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
  }, [joinedPlayer, cookiePlayerKey, forgetPlayerKey]);
  const view = useViewStream<PlayerView | RemovedView>(
    joinedPlayer && cookiePlayerKey === joinedPlayer.playerKey ? '/api/player/events' : null,
    { onRefused: checkPlayer, closeWhenHidden: true },
  );
  const removed = view !== undefined && 'removed' in view;
  const playerView = removed ? undefined : view;
  const phase = playerView?.phase;
  useEffect(() => {
    if (phase && phase !== 'playing') {
      clearDraft();
    }
  }, [phase]);
  const inGame = phase === 'playing';
  useEffect(() => {
    if (inGame || removed) {
      setRules(false);
    }
  }, [inGame, removed]);

  const joined = (next: JoinedPlayer): void => {
    savePlayerKey(next);
    setCookiePlayerKey(next.playerKey);
    setJoinedPlayer(next);
  };

  const screen = (): ReactNode => {
    if (rules && !inGame) {
      return (
        <PhoneRules
          lang={lang}
          times={DEFAULT_SETTINGS.times}
          target={playerView?.table?.target ?? DEFAULT_TARGET}
          title={t.rulesTitle}
          backLabel={t.rulesBack}
          onBack={() => setRules(false)}
        />
      );
    }

    if (!joinedPlayer) {
      return (
        <>
          {fullscreen.supported && !fullscreen.active && !fullscreenLeft && (
            <FullscreenCard texts={t} onEnable={fullscreen.toggle} />
          )}
          <JoinForm t={t} onJoined={joined} />
        </>
      );
    }

    if (removed) {
      return <PhoneRemoved t={t} onRejoin={forgetPlayerKey} />;
    }

    switch (playerView?.phase) {
      case 'lobby':
        return <PhoneLobby t={t} view={playerView} />;
      case 'playing':
        return (
          <PlayerKeyContext.Provider value={joinedPlayer.playerKey}>
            <PhoneGame t={t} view={playerView} />
          </PlayerKeyContext.Provider>
        );
      case 'ended':
        return <PhoneEnd t={t} view={playerView} />;
      case undefined:
        return <p className={styles.connecting}>{t.connecting}</p>;
    }
  };

  return (
    <div className={styles.phone}>
      {!inGame && (
        <PhoneHeader
          lang={lang}
          onLangChange={setLang}
          compact={!joinedPlayer}
          langSwitch={!rules && (!joinedPlayer || phase === 'lobby')}
          onInfo={joinedPlayer && playerView ? () => setRules(true) : undefined}
        />
      )}
      {screen()}
    </div>
  );
};
