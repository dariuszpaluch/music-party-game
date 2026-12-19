import type { Card, GameState } from './state';

export type Log = (line: string) => void;

const cardText = ({ spotifyId, title, artist, year, spotify }: Card): string =>
  spotify ? `song ${spotifyId}` : `"${title}" - ${artist} (${year})`;

export const describeChange = (prev: GameState, next: GameState): string[] => {
  const lines: string[] = [];
  const nameOf = (id: string): string =>
    (next.players.find((p) => p.id === id) ?? prev.players.find((p) => p.id === id))?.name ?? id;

  next.players
    .filter((p) => !prev.players.some(({ id }) => id === p.id))
    .forEach((p) => lines.push(`player joined: ${p.name}${p.phone ? '' : ' (phoneless)'}`));
  prev.players
    .filter((p) => !next.players.some(({ id }) => id === p.id))
    .forEach((p) => lines.push(`player removed: ${p.name}`));

  if (prev.phase !== next.phase) {
    switch (next.phase) {
      case 'playing':
        lines.push(`game started: ${next.players.length} players, ${next.table?.target} cards to win`);
        break;
      case 'ended':
        lines.push(`game ended: ${(next.result ?? []).map((s) => `${s.place}. ${nameOf(s.playerId)}`).join(', ')}`);
        break;
      default:
        lines.push('back to the lobby');
    }
  }

  const table = next.table;

  if (!table || next.phase !== 'playing') {
    return lines;
  }

  const before = prev.table?.turn;
  const turn = table.turn;

  if (prev.table?.paused !== table.paused && prev.table) {
    lines.push(table.paused ? 'game paused' : 'game resumed');
  }

  const sameTurn = before?.playerId === turn.playerId && before.card.spotifyId === turn.card.spotifyId;

  if (!before || !sameTurn) {
    lines.push(`round ${table.round}: ${nameOf(turn.playerId)} places ${cardText(turn.card)}`);
  } else {
    turn.steals
      .slice(before.steals.length)
      .forEach((s) => lines.push(`steal: ${nameOf(s.playerId)} at position ${s.position}`));

    if (turn.step === 'placing' && turn.position !== null && turn.position !== before.position) {
      lines.push(`${nameOf(turn.playerId)} confirmed position ${turn.position}`);
    } else if (before.step === 'placing' && turn.step !== 'placing' && turn.position !== null) {
      lines.push(`${nameOf(turn.playerId)} gave the answer at position ${turn.position}`);
    }

    if (before.step !== turn.step) {
      switch (turn.step) {
        case 'stealing':
          lines.push('steal window open');
          break;
        case 'revealed':
          lines.push(`reveal: ${turn.outcome}${turn.stolenBy ? `, card goes to ${nameOf(turn.stolenBy)}` : ''}`);
          break;
        default:
          lines.push('back to placing');
      }
    }
  }

  if (turn.problem !== (sameTurn ? before.problem : null)) {
    lines.push(turn.problem ? `music problem: ${turn.problem}` : 'music problem cleared');
  }

  return lines;
};
