import type { ReactNode } from 'react';

import type { TvView } from '../../shared/game';
import { HostControlsContext, type HostedGame } from '../hostControls/hostControls';
import { useViewStream } from '../shared/useViewStream';
import { TvEnd } from './game/end/TvEnd';
import { TvGame } from './game/TvGame';
import { TvLobby } from './lobby/TvLobby';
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

const hostedGameOf = (view: TvView | undefined): HostedGame | null =>
  view?.phase === 'playing'
    ? { turnId: view.turnId, next: view.next, canChangeSong: view.canChangeSong, paused: view.table.paused }
    : null;

export const TvScreen = (): ReactNode => {
  const t = useTvText();
  const view = useViewStream<TvView>('/api/host/events');

  return (
    <HostControlsContext.Provider value={{ t, sender: 'tv', game: hostedGameOf(view) }}>
      {screenOf(view)}
    </HostControlsContext.Provider>
  );
};
