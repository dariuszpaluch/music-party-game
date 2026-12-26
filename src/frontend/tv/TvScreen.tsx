import type { ReactNode } from 'react';

import type { TvView } from '../../shared/game';
import { HostControlsContext, hostedGameOf } from '../hostControls/hostControls';
import { useScreenAwake } from '../shared/useScreenAwake';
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

export const TvScreen = (): ReactNode => {
  const t = useTvText();
  const view = useViewStream<TvView>('/api/host/events');
  useScreenAwake(true);
  const game = view?.phase === 'playing' ? hostedGameOf(view, view.table) : null;

  return (
    <HostControlsContext.Provider value={{ t, sender: 'tv', game }}>{screenOf(view)}</HostControlsContext.Provider>
  );
};
