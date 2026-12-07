import type { GameState } from './state';
import { hostView, playerView } from './views';

const AT = '2026-12-07T18:00:00.000Z';
const STATE: GameState = {
  phase: 'lobby',
  players: [
    { id: 'p1', name: 'Kasia', color: '#5CC8FF', token: 'secret-1', joinedAt: AT },
    { id: 'p2', name: 'Ola', color: '#FF9F43', token: 'secret-2', joinedAt: AT },
  ],
};
const PUBLIC_PLAYERS = [
  { id: 'p1', name: 'Kasia', color: '#5CC8FF' },
  { id: 'p2', name: 'Ola', color: '#FF9F43' },
];

describe('views', () => {
  it('shows the host the players without their tokens', () => {
    const view = hostView(STATE);

    expect(view).toEqual({ phase: 'lobby', players: PUBLIC_PLAYERS });
    expect(JSON.stringify(view)).not.toContain('secret');
  });

  it('shows a player their own seat and the table, without any token', () => {
    const view = playerView(STATE, 'p2');

    expect(view).toEqual({ phase: 'lobby', me: PUBLIC_PLAYERS[1], players: PUBLIC_PLAYERS });
    expect(JSON.stringify(view)).not.toContain('secret');
  });

  it('has no view for a player who is not in the game', () => {
    expect(playerView(STATE, 'gone')).toBeUndefined();
  });
});
