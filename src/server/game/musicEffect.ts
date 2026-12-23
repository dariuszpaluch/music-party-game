import type { ChangeGame, GameChange } from './gameStore';
import type { GameState } from './state';
import type { TurnEffects } from './turnEffects';

/** `replay-song`: play the song at any step, e.g. after an Undo back to a revealed Turn. */
export type MusicEffect = 'play-turn' | 'replay-song' | 'reveal' | 'level' | 'pause' | 'resume' | 'background-music';

const playingTable = (state: GameState) => (state.phase === 'playing' ? state.table : null);

/**
 * A change that the host asked for as a music command too. `resume`: the host's Resume, which resumes the speaker also
 * when the game was not paused (the speaker may be paused outside the game, e.g. in the Spotify app).
 */
export type MusicRequest = 'resume';

const sameSong = (before: GameState, after: GameState): boolean => {
  const turnBefore = playingTable(before)?.turn;
  const turnAfter = playingTable(after)?.turn;

  return turnBefore?.id === turnAfter?.id && turnBefore?.card.spotifyId === turnAfter?.card.spotifyId;
};

/** The music effects of one change, in the order they run. Only the two states and the `request` decide. */
export const musicEffectsOf = ({ before, after }: GameChange, request?: MusicRequest): MusicEffect[] => {
  const tableBefore = playingTable(before);
  const tableAfter = playingTable(after);

  if (tableBefore && !tableAfter) {
    return ['pause', 'background-music'];
  }

  if (!tableAfter) {
    return [];
  }

  const { step } = tableAfter.turn;

  if (!tableBefore || !sameSong(before, after)) {
    if (step === 'placing') {
      return ['play-turn'];
    }

    return step === 'revealed' ? ['replay-song', 'reveal'] : ['replay-song'];
  }

  if (tableBefore.order.length && !tableAfter.order.length) {
    return ['pause'];
  }

  const effects: MusicEffect[] = [];

  if (request === 'resume' || tableBefore.paused !== tableAfter.paused) {
    effects.push(tableAfter.paused ? 'pause' : 'resume');
  }

  const wasRevealed = tableBefore.turn.step === 'revealed';

  if (wasRevealed !== (step === 'revealed')) {
    effects.push(wasRevealed ? 'level' : 'reveal');
  }

  return effects;
};

const RUN: Readonly<Record<MusicEffect, (effects: TurnEffects) => Promise<void>>> = {
  'play-turn': (effects) => effects.playTurn(),
  'replay-song': (effects) => effects.replaySong(),
  reveal: (effects) => effects.revealTurn(),
  level: (effects) => effects.levelTurn(),
  pause: (effects) => effects.pauseTurn(),
  resume: (effects) => effects.resumeTurn(),
  'background-music': (effects) => effects.backgroundMusic.start(),
};

/** A `ChangeGame` that plays the music of the change. */
export type MusicChangeGame = (change: Parameters<ChangeGame>[0], request?: MusicRequest) => ReturnType<ChangeGame>;

/**
 * The speaker follows every saved change: it resolves after the music effects of the change ran, in their order.
 * `effects` must use a `ChangeGame` without music, or a change of `effects` itself would play music again.
 */
export const withMusic =
  (changeGame: ChangeGame, effects: TurnEffects): MusicChangeGame =>
  async (change, request) => {
    const played = await changeGame(change);
    await Promise.all(musicEffectsOf(played, request).map((effect) => RUN[effect](effects)));

    return played;
  };
