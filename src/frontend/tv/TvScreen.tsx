import type { ReactNode } from 'react';

import type { TvView } from '../../shared/game';
import { HostControlsContext } from '../hostControls/hostControls';
import { useViewStream } from '../shared/useViewStream';
import { TvEnd } from './game/end/TvEnd';
import { TvGame } from './game/TvGame';
import { TvLobby } from './lobby/TvLobby';
import { useTvText } from './tvLang';

const screenOf = (view: TvView | undefined): ReactNode => {
  if (view?.phase === 'ended' && view.table && view.standings) {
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
  }

  if (view?.table && view.turnId !== null) {
    return <TvGame view={{ ...view, table: view.table, turnId: view.turnId }} />;
  }

  return <TvLobby players={view?.players ?? []} target={view?.target} settings={view?.settings} />;
};

export const TvScreen = (): ReactNode => {
  const t = useTvText();
  const view = useViewStream<TvView>('/api/host/events');

  return (
    <HostControlsContext.Provider
      value={{
        t,
        sender: 'tv',
        turnId: view?.turnId ?? null,
        next: view?.next ?? null,
        canChangeSong: view?.canChangeSong ?? false,
        paused: view?.table?.paused ?? false,
      }}
    >
      {screenOf(view)}
    </HostControlsContext.Provider>
  );
};
