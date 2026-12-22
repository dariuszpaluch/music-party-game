import type { AnswerMode } from '../../shared/game';
import type { GameProblem } from '../shared/i18n';
import { postAction } from '../shared/postAction';

export const PLAYER_KEY_HEADER = 'X-Player-Key';

export type PlayerAction =
  | { name: 'select'; position: number }
  | { name: 'confirm'; position: number }
  | { name: 'ask'; knows: boolean }
  | { name: 'answer'; position: number; title: string; artist: string; mode: AnswerMode }
  | { name: 'claimSteal' }
  | { name: 'pass' }
  | { name: 'confirmSteal'; position: number }
  | { name: 'skip' }
  | { name: 'trade' }
  | { name: 'verdict'; accepted: boolean; turnId: string };

const ROUTES: Record<PlayerAction['name'], string> = {
  select: '/api/player/select',
  confirm: '/api/player/confirm',
  ask: '/api/player/ask',
  answer: '/api/player/answer',
  claimSteal: '/api/player/steal/claim',
  pass: '/api/player/steal/pass',
  confirmSteal: '/api/player/steal',
  skip: '/api/player/skip',
  trade: '/api/player/trade',
  verdict: '/api/player/phone-host/game/verdict',
};

/** Resolves to the refusal code of the server, `failed` when offline, or null when the server took the action. */
export const sendPlayerAction = (playerKey: string, { name, ...body }: PlayerAction): Promise<GameProblem | null> =>
  postAction(ROUTES[name], body, { [PLAYER_KEY_HEADER]: playerKey });
