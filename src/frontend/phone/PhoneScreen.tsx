import { useCallback, useEffect, useState, type ReactNode } from 'react';

import type { JoinedPlayer, PlayerView, RemovedView } from '../../shared/game';
import { DICTIONARY, useLang } from '../shared/i18n';
import { useScreenAwake } from '../shared/useScreenAwake';
import { useViewStream } from '../shared/useViewStream';
import { PhoneHeader } from '../ui/PhoneHeader';
import { openSession, playerExists } from './api';
import { clearDraft } from './draft';
import { PhoneEnd } from './end/PhoneEnd';
import { PhoneHostArea } from './host/PhoneHostArea';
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
  useScreenAwake(!!phase && phase !== 'ended');
  useEffect(() => {
    if (phase && phase !== 'playing') {
      clearDraft();
    }
  }, [phase]);
  const inGame = phase === 'playing';
  useEffect(() => {
    if (inGame || removed || !joinedPlayer) {
      setRules(false);
    }
  }, [inGame, removed, joinedPlayer]);

  const joined = (next: JoinedPlayer): void => {
    savePlayerKey(next);
    setCookiePlayerKey(next.playerKey);
    setJoinedPlayer(next);
  };

  const openRulesFromLobby = (): void => {
    window.scrollTo(0, 0);
    setRules(true);
  };

  const playerScreen = (currentView: PlayerView, playerKey: string): ReactNode => {
    if (rules && currentView.phase !== 'playing') {
      return (
        <PhoneRules
          lang={lang}
          times={currentView.times}
          target={currentView.target}
          title={t.rulesTitle}
          backLabel={t.rulesBack}
          onBack={() => setRules(false)}
        />
      );
    }

    switch (currentView.phase) {
      case 'lobby':
        return <PhoneLobby t={t} view={currentView} onRules={openRulesFromLobby} />;
      case 'playing':
        return (
          <PlayerKeyContext.Provider value={playerKey}>
            <PhoneGame t={t} view={currentView} />
          </PlayerKeyContext.Provider>
        );
      case 'ended':
        return <PhoneEnd t={t} view={currentView} />;
    }
  };

  const screen = (): ReactNode => {
    if (!joinedPlayer) {
      return <JoinForm t={t} onJoined={joined} />;
    }

    if (removed) {
      return <PhoneRemoved t={t} onRejoin={forgetPlayerKey} />;
    }

    if (!playerView) {
      return <p className={styles.connecting}>{t.connecting}</p>;
    }

    return (
      <PhoneHostArea t={t} view={playerView} playerKey={joinedPlayer.playerKey}>
        {playerScreen(playerView, joinedPlayer.playerKey)}
      </PhoneHostArea>
    );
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
