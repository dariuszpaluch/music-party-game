import { findPlayer } from './players';
import type { Card, GameState, Turn } from './state';

export type Log = (line: string) => void;

const cardText = ({ spotifyId, title, artist, year, spotify }: Card): string =>
  spotify ? `song ${spotifyId}` : `"${title}" - ${artist} (${year})`;

type GameChange = { prev: GameState; next: GameState };
type NameOf = (playerId: string) => string;

const playerLines = ({ prev, next }: GameChange): string[] => [
  ...next.players
    .filter((p) => !prev.players.some(({ id }) => id === p.id))
    .map((p) => `player joined: ${p.name}${p.phone ? '' : ' (phoneless)'}`),
  ...prev.players.filter((p) => !next.players.some(({ id }) => id === p.id)).map((p) => `player removed: ${p.name}`),
];

const phaseLines = ({ prev, next }: GameChange, nameOf: NameOf): string[] => {
  if (prev.phase === next.phase) {
    return [];
  }

  switch (next.phase) {
    case 'playing':
      return [`game started: ${next.players.length} players, ${next.table.target} cards to win`];
    case 'ended':
      return [`game ended: ${next.result.map((s) => `${s.place}. ${nameOf(s.playerId)}`).join(', ')}`];
    default:
      return ['back to the lobby'];
  }
};

const stealsOf = (turn: Turn) => ('steals' in turn ? turn.steals : []);

const turnLines = ({ prev, next }: GameChange, nameOf: NameOf): string[] => {
  if (next.phase !== 'playing') {
    return [];
  }

  const lines: string[] = [];
  const { table } = next;
  const { turn } = table;
  const tableBefore = prev.phase === 'lobby' ? undefined : prev.table;
  const before = tableBefore?.turn;

  if (tableBefore && tableBefore.paused !== table.paused) {
    lines.push(table.paused ? 'game paused' : 'game resumed');
  }

  const sameTurn = before?.playerId === turn.playerId && before.card.spotifyId === turn.card.spotifyId;

  if (!before || !sameTurn) {
    lines.push(`round ${table.round}: ${nameOf(turn.playerId)} places ${cardText(turn.card)}`);
  } else {
    stealsOf(turn)
      .slice(stealsOf(before).length)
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
          lines.push(
            `reveal: ${turn.outcome}${turn.answer && turn.stolenBy ? `, card goes to ${nameOf(turn.stolenBy)}` : ''}`,
          );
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

export const describeChange = (change: GameChange): string[] => {
  const { prev, next } = change;
  const nameOf: NameOf = (playerId) => (findPlayer(next, playerId) ?? findPlayer(prev, playerId))?.name ?? playerId;

  return [...playerLines(change), ...phaseLines(change, nameOf), ...turnLines(change, nameOf)];
};
