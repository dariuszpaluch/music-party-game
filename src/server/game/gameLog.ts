import type { Card, GameState } from './state';

/** Writes one line to the app log (the terminal). */
export type Log = (line: string) => void;

/**
 * A card as the log shows it.
 * @param card - The song card.
 */
const cardText = ({ title, artist, year }: Card): string => `"${title}" - ${artist} (${year})`;

/**
 * What one game change did, in short lines for the terminal.
 * @param prev - The game before the change.
 * @param next - The game after the change.
 * @returns the lines; empty when nothing worth a line changed.
 */
export const describeChange = (prev: GameState, next: GameState): string[] => {
  const lines: string[] = [];
  const nameOf = (id: string): string =>
    (next.players.find((p) => p.id === id) ?? prev.players.find((p) => p.id === id))?.name ?? id;

  next.players
    .filter((p) => !prev.players.some(({ id }) => id === p.id))
    .forEach((p) => lines.push(`player joined: ${p.name}${p.phone ? '' : ' (no phone)'}`));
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
  if (!table || next.phase !== 'playing') return lines;
  const before = prev.table?.turn;
  const turn = table.turn;
  if (prev.table?.paused !== table.paused && prev.table) lines.push(table.paused ? 'game paused' : 'game resumed');

  const sameTurn = before?.playerId === turn.playerId && before.card.trackId === turn.card.trackId;
  if (!before || !sameTurn) {
    lines.push(`round ${table.round}: ${nameOf(turn.playerId)} guesses ${cardText(turn.card)}`);
  } else {
    turn.steals.slice(before.steals.length).forEach((s) => lines.push(`steal: ${nameOf(s.playerId)} at gap ${s.gap}`));
    if (turn.step === 'guessing' && turn.gap !== null && turn.gap !== before.gap) {
      lines.push(`${nameOf(turn.playerId)} picked gap ${turn.gap}`);
    } else if (before.step === 'guessing' && turn.step !== 'guessing' && turn.gap !== null) {
      lines.push(`${nameOf(turn.playerId)} locked in at gap ${turn.gap}`);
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
          lines.push('back to guessing');
      }
    }
  }
  if (turn.problem !== (sameTurn ? before.problem : null)) {
    lines.push(turn.problem ? `music problem: ${turn.problem}` : 'music problem cleared');
  }
  return lines;
};
