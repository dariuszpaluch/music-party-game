import type { ReactNode } from 'react';

import type { TvView } from '../../shared/game';
import { SONG_FILE_EVENT, type SongFilePlay } from '../../shared/music';
import { HostControlsContext, hostedGameOf } from '../hostControls/hostControls';
import { useViewStream } from '../shared/useViewStream';
import { TvEnd } from './game/end/TvEnd';
import { TvGame } from './game/TvGame';
import { TvLobby } from './lobby/TvLobby';
import { useSongFile } from './songFile/useSongFile';
import { useTvText } from './tvLang';

const screenOf = (view: TvView | undefined): ReactNode => {
  switch (view?.phase) {
    case 'playing':
      return <TvGame view={view} />;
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
      return <TvLobby players={view?.players ?? []} target={view?.target} settings={view?.settings} />;
  }
};

export const TvScreen = (): ReactNode => {
  const t = useTvText();
  const { audioRef, follow } = useSongFile();
  const view = useViewStream<TvView, SongFilePlay | null>('/api/host/events', {
    otherEvent: { name: SONG_FILE_EVENT, onEvent: follow },
  });
  const game = view?.phase === 'playing' ? hostedGameOf(view, view.table) : null;

  return (
    <HostControlsContext.Provider value={{ t, sender: 'tv', game }}>
      {screenOf(view)}
      <audio ref={audioRef} preload="auto" data-testid="song-file" />
    </HostControlsContext.Provider>
  );
};
