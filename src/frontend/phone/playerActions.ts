import { PLAYER_MOVE_ADDRESSES, type PlayerMove } from '../../shared/moves';
import type { GameProblem } from '../shared/i18n';
import { postAction } from '../shared/postAction';

export const PLAYER_KEY_HEADER = 'X-Player-Key';

export type PlayerAction = PlayerMove | { name: 'verdict'; accepted: boolean; turnId: string };

const ADDRESSES: Record<PlayerAction['name'], string> = {
  ...PLAYER_MOVE_ADDRESSES,
  verdict: '/player/phone-host/game/verdict',
};

/** Resolves to the refusal code of the server, `failed` when offline, or null when the server took the action. */
export const sendPlayerAction = (playerKey: string, { name, ...body }: PlayerAction): Promise<GameProblem | null> =>
  postAction(`/api${ADDRESSES[name]}`, body, { [PLAYER_KEY_HEADER]: playerKey });
