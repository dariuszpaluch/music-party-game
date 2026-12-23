import type { ReactNode } from 'react';

import type { TvView } from '../../shared/game';
import { useViewStream } from '../shared/useViewStream';
import { TvEnd } from './game/end/TvEnd';
import { TvGame } from './game/TvGame';
import { TvLobby } from './lobby/TvLobby';

export const TvScreen = (): ReactNode => {
  const view = useViewStream<TvView>('/api/host/events');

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
