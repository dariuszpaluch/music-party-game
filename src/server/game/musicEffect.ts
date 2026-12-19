import type { ChangeGame, GameChange } from './gameStore';
import type { GameState } from './state';
import type { TurnEffects } from './turnEffects';

/** `replay-song`: play the song at any step, e.g. after an Undo back to a revealed Turn. */
export type MusicEffect = 'play-turn' | 'replay-song' | 'reveal' | 'level' | 'pause' | 'resume';

const playingTable = (state: GameState) => (state.phase === 'playing' ? state.table : null);

const sameSong = (before: GameState, after: GameState): boolean => {
  const was = playingTable(before)?.turn;
  const is = playingTable(after)?.turn;

  return was?.id === is?.id && was?.card.spotifyId === is?.card.spotifyId;
};

/** The music effects of one change, in the order they run. Only the two states decide. */
export const musicEffectsOf = ({ before, after }: GameChange): MusicEffect[] => {
  const was = playingTable(before);
  const is = playingTable(after);

  if (was && !is) {
    return ['pause'];
  }

  if (!is) {
    return [];
  }

  const { step } = is.turn;

  if (!was || !sameSong(before, after)) {
    if (step === 'placing') {
      return ['play-turn'];
    }

    return step === 'revealed' ? ['replay-song', 'reveal'] : ['replay-song'];
  }

  if (was.order.length && !is.order.length) {
    return ['pause'];
  }

  if (was.paused !== is.paused) {
    return [is.paused ? 'pause' : 'resume'];
  }

  const wasRevealed = was.turn.step === 'revealed';

  if (wasRevealed === (step === 'revealed')) {
    return [];
  }

  return wasRevealed ? ['level'] : ['reveal'];
};

const RUN: Readonly<Record<MusicEffect, (effects: TurnEffects) => Promise<void>>> = {
  'play-turn': (effects) => effects.playTurn(),
  'replay-song': (effects) => effects.replaySong(),
  reveal: (effects) => effects.revealTurn(),
  level: (effects) => effects.levelTurn(),
  pause: (effects) => effects.pauseTurn(),
  resume: (effects) => effects.resumeTurn(),
};

/**
 * The speaker follows every saved change: it resolves after the music effects of the change ran. `effects` must use a
 * `ChangeGame` without music, or a change of `effects` itself would play music again.
 */
export const withMusic =
  (changeGame: ChangeGame, effects: TurnEffects): ChangeGame =>
  async (change) => {
    const played = await changeGame(change);
    // `effects` runs its calls one after another, in the order they are made.
    await Promise.all(musicEffectsOf(played).map((effect) => RUN[effect](effects)));

    return played;
  };
