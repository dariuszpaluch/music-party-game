import { PLAYER_KEY_HEADER } from '../../shared/game';
import { HOST_MOVE_ADDRESSES, PLAYER_MOVE_ADDRESSES, type PhoneHostMove, type PlayerMove } from '../../shared/moves';
import type { GameProblem } from '../shared/i18n';
import { postAction } from '../shared/postAction';

export type PlayerAction = PlayerMove | Extract<PhoneHostMove, { name: 'verdict' }>;

const ADDRESSES: Record<PlayerAction['name'], string> = {
  ...PLAYER_MOVE_ADDRESSES,
  verdict: `/player/phone-host${HOST_MOVE_ADDRESSES.verdict}`,
};

/** Resolves to the refusal code of the server, `failed` when offline or aborted, or null when the server took the action. */
export const sendPlayerAction = (
  playerKey: string,
  { name, ...body }: PlayerAction,
  signal?: AbortSignal,
): Promise<GameProblem | null> =>
  postAction(`/api${ADDRESSES[name]}`, body, { headers: { [PLAYER_KEY_HEADER]: playerKey }, signal });
