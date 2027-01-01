import type { ReactNode } from 'react';

import type { TvView } from '../../shared/game';
import { SONG_FILE_EVENT, type SongFileEvent } from '../../shared/music';
import { HostControlsContext, hostedGameOf } from '../hostControls/hostControls';
import { useScreenAwake } from '../shared/useScreenAwake';
import { useViewStream } from '../shared/useViewStream';
import { TvEnd } from './game/end/TvEnd';
import { TvGame } from './game/TvGame';
import { TvLobby } from './lobby/TvLobby';
import { TurnSoundOnButton } from './songFile/TurnSoundOnButton';
import { useSongFile } from './songFile/useSongFile';
import { useTvText } from './tvLang';
import styles from './TvScreen.module.css';

const screenOf = (view: TvView | undefined, turnSoundOn: () => void): ReactNode => {
  switch (view?.phase) {
    case 'playing':
      return <TvGame view={view} turnSoundOn={turnSoundOn} />;
    case 'ended':
      return (
        <TvEnd
          players={view.players}
          standings={view.standings}
          rounds={view.table.round}
          turnSkip={view.table.turnSkip}
          undo={view.undo}
          lastSong={view.table.turn.reveal?.card ?? null}
        />
      );
    default:
      return (
        <TvLobby
          players={view?.players ?? []}
          target={view?.target}
          settings={view?.settings}
          versions={view?.hostDataVersions}
          introId={view?.introId ?? null}
        />
      );
  }
};

export const TvScreen = (): ReactNode => {
  const t = useTvText();
  const { audioRef, follow, isBlocked, turnSoundOn } = useSongFile();
  const view = useViewStream<TvView, SongFileEvent>('/api/host/events', {
    otherEvent: { name: SONG_FILE_EVENT, onEvent: follow },
    onLost: () => follow(null),
  });
  const isGameAskingForSound = view?.phase === 'playing' && view.problem === 'sound-blocked';
  useScreenAwake(true);
  const game = view?.phase === 'playing' ? hostedGameOf(view, view.table) : null;

  return (
    <HostControlsContext.Provider value={{ t, sender: 'tv', game }}>
      {screenOf(view, turnSoundOn)}
      {isBlocked && !isGameAskingForSound && (
        <div className={styles.turnSoundOn}>
          <TurnSoundOnButton onClick={turnSoundOn} />
        </div>
      )}
      <audio ref={audioRef} preload="auto" data-testid="song-file" />
    </HostControlsContext.Provider>
  );
};
