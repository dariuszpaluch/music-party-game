import { PLAYER_KEY_HEADER } from '../../shared/game';
import { PLAYER_MOVE_ADDRESSES, type PlayerMove } from '../../shared/moves';
import type { GameProblem } from '../shared/i18n';
import { postAction } from '../shared/postAction';

/** Resolves to the refusal code of the server, `failed` when offline, or null when the server took the Move. */
export const sendPlayerAction = (playerKey: string, { name, ...body }: PlayerMove): Promise<GameProblem | null> =>
  postAction(`/api${PLAYER_MOVE_ADDRESSES[name]}`, body, { [PLAYER_KEY_HEADER]: playerKey });
