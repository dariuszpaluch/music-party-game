import { parseWith } from '@home/core';
import express from 'express';
import { z } from 'zod';
import type { DeckCard, EditionCode } from '../../shared/decks';
import { ANSWER_MAX_LENGTH } from '../../shared/game';
import type { MusicBackend } from '../music/musicPlayer';
import { requireSeat, tokenOf } from '../player/playerRoutes';
import { refuse, type ChangeGame, type GameDocument } from './gameStore';
import type { Card } from './state';
import { judgeAnswer, lockIn, next, reveal, start } from './turn';
import type { createTurnEffects } from './turnEffects';

const typed = z.string().trim().max(ANSWER_MAX_LENGTH).default('');
const lockInSchema = z.object({ gap: z.number().int().min(0), title: typed, artist: typed });
const answerSchema = z.object({ accepted: z.boolean() });

type GameRouteOptions = {
  game: GameDocument;
  changeGame: ChangeGame;
  music: MusicBackend;
  /** Whether the host has picked a speaker. */
  speakerPicked: () => Promise<boolean>;
  buildGameDeck: (random: () => number) => Promise<{ cards: DeckCard[]; picked: EditionCode[] }>;
  effects: ReturnType<typeof createTurnEffects>;
  random: () => number;
};

/**
 * A deck card as the game keeps it.
 * @param card - Deck card.
 * @returns the card without its editions.
 */
const toCard = ({ trackId, title, artist, year }: DeckCard): Card => ({ trackId, title, artist, year });

/**
 * The game moves: start, "Next" and the answer verdict for the host, the lock-in for the active phone. Each answers 204 after the state
 * is saved and the music is done; a music failure shows in the host view, never as an error answer.
 * @param options - Game, music, deck builder, effects and the random function.
 * @returns `host` (mount under `/api/host`) and `player` (mount under `/api`).
 */
export const createGameRoutes = ({
  game,
  changeGame,
  music,
  speakerPicked,
  buildGameDeck,
  effects,
  random,
}: GameRouteOptions) => {
  const host = express.Router();
  host.post('/game/start', async (_req, res) => {
    const state = await game.get();
    if (state.phase !== 'lobby') refuse('already-started');
    if (!state.players.length) refuse('no-players');
    if (!(await music.connected())) refuse('not-connected');
    if (!(await speakerPicked())) refuse('no-speaker');
    const { cards, picked } = await buildGameDeck(random);
    await changeGame((current) => start(current, { cards: cards.map(toCard), editions: picked, random }));
    await effects.playTurn();
    res.status(204).end();
  });
  host.post('/game/next', async (_req, res) => {
    await changeGame(next);
    await effects.playTurn();
    res.status(204).end();
  });
  // The host accepts or rejects the typed answer of the revealed turn
  host.post('/game/answer', async (req, res) => {
    const { accepted } = parseWith(answerSchema, req.body);
    await changeGame((state) => judgeAnswer(state, accepted));
    res.status(204).end();
  });
  // The host fixed the speaker (or Spotify): play the song of the turn again
  host.post('/game/retry', async (_req, res) => {
    // A restart between the saved reveal and its music leaves the volume at half and no cover
    const step = (await game.get()).table?.turn.step;
    await (step === 'revealed' ? effects.revealTurn() : effects.playTurn());
    res.status(204).end();
  });

  const player = express.Router();
  // No steal window yet: the reveal follows the lock-in at once
  player.post('/player/lock-in', async (req, res) => {
    const { gap, title, artist } = parseWith(lockInSchema, req.body);
    const { id } = requireSeat(await game.get(), tokenOf(req));
    await changeGame((state) => reveal(lockIn(state, id, gap, { title, artist })));
    await effects.revealTurn();
    res.status(204).end();
  });
  return { host, player };
};
