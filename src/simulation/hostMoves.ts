import fc from 'fast-check';
import { isDeepStrictEqual } from 'util';

import { nextDeadline } from '../server/game/clock';
import type { GameState } from '../server/game/state';
import { tvView } from '../server/game/views';
import { toPlacing } from './endMoves';
import { checkInvariants, switchedOffCount, move, queueIds, type Sent, type Sim, type SimCommand } from './harness';
import { probePaused, resetRefusalCounts } from './pauseProbes';
import { pauseChange, playingTable, resetPauseCounts, resumeChange, stepOf, unchanged } from './pauseRules';
import { claim } from './stealMoves';
import { answerAsk, positionChange, positionOf, mayChoosePosition, sendPosition } from './turnMoves';

export const resetHostCounts = (): void => {
  resetPauseCounts();
  resetRefusalCounts();
  Object.assign(songChangeCounts, { allowed: 0, forbidden: 0 });
};

const passPart = async (sim: Sim, state: GameState, quarters: number): Promise<boolean> => {
  const at = nextDeadline(state);

  if (at === null) {
    return false;
  }

  await sim.passTime(Math.floor(((at - sim.now()) * quarters) / 4));

  return true;
};

const pauseAfter = (quarters: number): SimCommand =>
  move(`pause${quarters ? 'Later' : ''}`, async (sim, state) => {
    if (quarters) {
      await passPart(sim, state, quarters);
    }

    return {
      res: await sim.send('/host/game/pause'),
      expect: playingTable(state) ? 'ok' : 'refused',
      changes: pauseChange(sim.now()),
    } satisfies Sent;
  });

export const pause = pauseAfter(0);
const pauseMove = fc.constantFrom(0, 0, 1, 2, 3).map(pauseAfter);

export const resume = move('resume', async (sim, state) =>
  playingTable(state)?.paused
    ? ({ res: await sim.send('/host/game/resume'), expect: 'ok', changes: resumeChange(sim.now()) } satisfies Sent)
    : null,
);
const resumeMove = fc.constant(resume);

const timePassesMove = fc
  .constantFrom(1, 2, 3)
  .map((quarters) =>
    move('timePasses', async (sim, state) =>
      (await passPart(sim, state, quarters)) ? ({ expect: 'ok', changes: unchanged } satisfies Sent) : null,
    ),
  );

const pauseBreak = (quarters: number, seconds: number): SimCommand =>
  move(`pauseBreak${quarters ? 'Later' : ''}`, async (sim, state) => {
    if (!playingTable(state) || playingTable(state)?.paused) {
      return null;
    }

    if (quarters) {
      await passPart(sim, state, quarters);
    }

    const pausedAt = sim.now();
    const paused = await sim.send('/host/game/pause');

    if (!paused.ok) {
      throw new Error(`pause answered ${paused.status} ${await paused.text()}`);
    }

    const mid = await sim.game();
    pauseChange(pausedAt)(state, mid);
    await checkInvariants(mid, sim, state, true);
    await sim.passTime(seconds * 1000);

    if (await sim.clockRunsOut()) {
      throw new Error('a clock ran out in a paused game');
    }

    await probePaused(sim, mid);
    const resumedAt = sim.now();

    return {
      res: await sim.send('/host/game/resume'),
      expect: 'ok',
      changes: (_before, after) => resumeChange(resumedAt)(mid, after),
    } satisfies Sent;
  });

const pauseBreakMove = fc
  .record({ quarters: fc.constantFrom(0, 1, 2, 3), seconds: fc.integer({ min: 1, max: 3600 }) })
  .map(({ quarters, seconds }) => pauseBreak(quarters, seconds));

const toAnswerStep = move('toAnswerStep', async (sim, state) => {
  const position = positionOf(state, 'right');

  if (!mayChoosePosition(state, position) || state.table?.turn.position !== null) {
    return null;
  }

  return {
    res: await sendPosition(sim, state, 'confirm', { position }),
    expect: 'ok',
    changes: positionChange('confirm', position),
  } satisfies Sent;
});

export const toWindow = move('toWindow', async (sim, state) => {
  const position = positionOf(state, 'right');

  if (!mayChoosePosition(state, position)) {
    return null;
  }

  return {
    res: await sendPosition(sim, state, 'answer', { position }),
    expect: 'ok',
    changes: positionChange('answer', position),
  } satisfies Sent;
});

const PAUSE_AT_STEPS = ['ask', 'answerStep', 'window', 'thiefSelection'] as const;

const PREPARE: Record<(typeof PAUSE_AT_STEPS)[number], SimCommand[]> = {
  ask: [toPlacing, toAnswerStep],
  answerStep: [toPlacing, toAnswerStep, answerAsk(true, false, true)],
  window: [toPlacing, toWindow],
  thiefSelection: [toPlacing, toWindow, claim(0, true)],
};

const pauseAtMove = fc
  .record({
    step: fc.constantFrom(...PAUSE_AT_STEPS),
    quarters: fc.constantFrom(0, 1, 2, 3),
    seconds: fc.integer({ min: 1, max: 3600 }),
  })
  .map(({ step, quarters, seconds }): SimCommand => ({
    check: () => true,
    run: async (model, sim) => {
      for (const part of PREPARE[step]) {
        await part.run(model, sim);
      }

      const table = playingTable(await sim.game());

      if (table && !table.paused && stepOf(table.turn) === step) {
        await pauseBreak(quarters, seconds).run(model, sim);
      }
    },
    toString: () => `pauseAt(${step})`,
  }));

const turnIdFor = (state: GameState, stale: boolean): string => (state.table && !stale ? state.table.turn.id : 'old');

/** The players as they were before the Song of the Turn: no Card, no Token from the Verdict, the paid Steals given back. */
const playersWithoutSong = ({ players, table }: GameState): GameState['players'] => {
  const turn = table?.turn;

  if (!turn?.answer) {
    return players;
  }

  const [thief, stolenBy] =
    turn.step === 'revealed'
      ? [turn.timedOutThief, turn.stolenBy]
      : [turn.step === 'stealing' && turn.thief?.playerId, null];
  const steals = turn.step === 'placing' ? [] : turn.steals;

  return players.map((player) => {
    const isActive = player.id === turn.playerId;
    const hasPaid = player.id === thief || steals.some(({ playerId }) => playerId === player.id);
    const isRight = isActive && turn.step === 'revealed' && turn.outcome === 'right';
    const change = (hasPaid ? 1 : 0) - (isActive && turn.answer?.tokenGranted ? 1 : 0);

    return {
      ...player,
      tokens: Math.max(0, player.tokens + change),
      timeline: player.timeline.filter(({ spotifyId }) => spotifyId !== turn.card.spotifyId),
      stats: {
        right: player.stats.right - (isRight ? 1 : 0),
        steals: player.stats.steals - (player.id === stolenBy ? 1 : 0),
      },
    };
  });
};

const newSongChange =
  (nowMs: number): NonNullable<Sent['changes']> =>
  (before, after) => {
    const [was, now] = [before.table, after.table];

    if (!was || !now) {
      throw new Error('no table');
    }

    const [top] = was.deck;
    const ids = (cards: readonly { spotifyId: string }[]) => cards.map(({ spotifyId }) => spotifyId);

    if (now.turn.card.spotifyId !== top?.spotifyId) {
      throw new Error('the new song is not the top card of the deck');
    }

    if (!isDeepStrictEqual(queueIds(now), queueIds(was).slice(1))) {
      throw new Error('the deck lost more than its top card');
    }

    if (
      !isDeepStrictEqual(ids(now.droppedCards), [
        ...ids(was.droppedCards).filter((id) => id !== was.turn.card.spotifyId),
        was.turn.card.spotifyId,
      ])
    ) {
      throw new Error('the old song is not the last Dropped card');
    }

    if (now.turn.playerId !== was.turn.playerId || now.turn.step !== 'placing' || now.turn.position !== null) {
      throw new Error(`the new turn is ${now.turn.playerId} in ${now.turn.step} with position ${now.turn.position}`);
    }

    if (!isDeepStrictEqual(playersWithoutSong(before), after.players)) {
      throw new Error('a player kept or lost something because of the omitted song');
    }

    const { clock } = now.turn;

    if (clock?.name !== 'selection' || clock.endsAt !== nowMs + clock.ms) {
      throw new Error(`the new turn has the clock ${JSON.stringify(clock)}, not a Selection clock of the full time`);
    }
  };

/** What `canOmitSong` said before an Omit song of the simulator. */
export const songChangeCounts = { allowed: 0, forbidden: 0 };

const viewAgreesOnSongChange = (state: GameState, isAccepted: boolean, nowMs: number): void => {
  const { canOmitSong } = tvView(state, nowMs);

  if (canOmitSong !== isAccepted) {
    throw new Error(`canOmitSong is ${canOmitSong}, but the server ${isAccepted ? 'took' : 'refused'} the change`);
  }

  songChangeCounts[canOmitSong ? 'allowed' : 'forbidden'] += 1;
};

const omitSongMove = fc
  .record({ stale: fc.constantFrom(false, false, false, true), ready: fc.boolean() })
  .map(({ stale, ready }): SimCommand => {
    const command = move(`omitSong${stale ? '(stale)' : ''}`, async (sim, state) => {
      const table = playingTable(state);
      const [nowMs, before] = [sim.now(), await switchedOffCount(sim)];
      const res = await sim.send('/host/game/omit-song', { turnId: turnIdFor(state, stale) });
      const isActiveHere = state.players.some(({ id }) => id === table?.turn.playerId);
      const may = !!table && isActiveHere && !table.paused && table.deck.length > 0 && !stale;

      if (!stale) {
        viewAgreesOnSongChange(state, res.ok, nowMs);
      }

      const want = before + (may ? 1 : 0);

      if ((await switchedOffCount(sim)) !== want) {
        throw new Error(`omitSong: the switched-off songs are not ${want}`);
      }

      return { res, expect: may ? 'ok' : 'refused', changes: newSongChange(nowMs) } satisfies Sent;
    });

    if (!ready) {
      return command;
    }

    return {
      check: () => true,
      run: async (model, sim) => {
        await toPlacing.run(model, sim);
        await command.run(model, sim);
      },
      toString: () => `${command}(ready)`,
    };
  });

const stopAutoAdvanceMove = fc.constantFrom(false, false, false, true).map((stale) =>
  move(`stopAutoAdvance${stale ? '(stale)' : ''}`, async (sim, state) => {
    const table = playingTable(state);
    const res = await sim.send('/host/game/stop-auto-advance', { turnId: turnIdFor(state, stale) });

    if (!table || stale) {
      return { res, expect: 'ok', changes: unchanged } satisfies Sent;
    }

    if (table.turn.step !== 'revealed') {
      return { res, expect: 'refused' } satisfies Sent;
    }

    if (res.ok && (await sim.clockRunsOut())) {
      throw new Error('a clock ran out after the host stopped the auto-advance');
    }

    if (res.ok) {
      await sim.passTime(60 * 60 * 1000);
    }

    return {
      res,
      expect: 'ok',
      changes: (before, after) => {
        const stopped = { ...table, turn: { ...table.turn, autoAdvanceStopped: true, clock: null } };

        if (!isDeepStrictEqual(after, { ...before, table: stopped })) {
          throw new Error('the stop changed more than the auto-advance (or recorded an undo step)');
        }
      },
    } satisfies Sent;
  }),
);

export const hostMoves: fc.Arbitrary<SimCommand>[] = [
  fc.oneof(
    { arbitrary: pauseBreakMove, weight: 4 },
    { arbitrary: pauseAtMove, weight: 2 },
    { arbitrary: pauseMove, weight: 1 },
    { arbitrary: resumeMove, weight: 3 },
  ),
];
export const rareHostMoves: fc.Arbitrary<SimCommand>[] = [fc.oneof(timePassesMove, omitSongMove, stopAutoAdvanceMove)];
