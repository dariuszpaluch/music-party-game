import type { MusicProblem } from '../../shared/music';
import { KvStore } from '../core';
import { FAKE_UNAVAILABLE_TRACK, createFakeMusic, type FakeMusic } from '../music/fakeMusic';
import { MusicError } from '../music/musicPlayer';
import { createMusicSettings } from '../music/musicSettings';
import { createSongCovers } from '../music/songCovers';
import { createSpeaker, type Speaker } from '../music/speaker';
import { createHub } from '../realtime/hub';
import { lobby, runningGame, startedGame } from '../testing/gameFixtures';
import { answerAsk } from './ask';
import { endGame, finishGame } from './ending';
import { createChangeGame, createGameDocument, type GameDocument } from './gameStore';
import { setPaused } from './hostActions';
import { setProblem } from './musicResults';
import { next } from './nextTurn';
import { removePlayer } from './removal';
import { setSettings } from './settings';
import { skip } from './spend';
import type { Card, GameState, PlayingGame } from './state';
import { startSteal } from './steal';
import { turnStepOf, playingGame } from './table';
import { confirmSelection, giveAnswer, reveal } from './turn';
import { createTurnEffects, type TurnEffects } from './turnEffects';

const SALON = { id: 'sonos-salon', name: 'Sonos Salon', restricted: false, supportsVolume: true };
const card = (songId: string, year: number): Card => ({
  songId,
  sources: { spotifyId: songId },
  title: songId,
  artist: 'x',
  year,
});
const UNAVAILABLE_ID = FAKE_UNAVAILABLE_TRACK.split(':')[2];

describe('turn effects (fake speaker)', () => {
  let store: KvStore;
  let game: GameDocument;
  let music: FakeMusic;
  let speaker: () => Promise<typeof SALON>;
  let chosenSpeaker: Speaker;
  let covers: string[];
  let tvOpen: boolean;

  const spotifyCovers = createSongCovers({
    fileCover: async () => null,
    spotifyCover: async (spotifyId) => {
      covers.push(spotifyId);

      return `https://i.scdn.co/image/${spotifyId}`;
    },
  });

  const setUp = async (
    cards: Card[],
    songCovers: Parameters<typeof createTurnEffects>[0]['covers'] = spotifyCovers,
  ) => {
    await game.set(runningGame(lobby('Kasia'), cards));

    const settings = createMusicSettings(store);
    await settings.set({ speaker: { id: SALON.id, name: SALON.name }, revealVolume: 70, quietVolume: 35 });
    music.player.devices = async () => [await speaker()];
    chosenSpeaker = createSpeaker({
      music,
      settings,
      turnStep: async () => turnStepOf(await game.get()),
      backgroundSongs: async () => [{ spotifyId: 'background' }],
      random: () => 0,
      canPlayBackground: () => tvOpen,
    });

    return createTurnEffects({
      game,
      changeGame: createChangeGame(game, createHub()),
      speaker: chosenSpeaker,
      covers: songCovers,
      onSongPlay: () => undefined,
    });
  };

  const turn = async () => playingGame(await game.get()).table.turn;

  beforeEach(async () => {
    store = new KvStore(':memory:');
    game = createGameDocument(store);
    music = createFakeMusic();
    await music.completeLogin('c', 'r');
    speaker = async () => SALON;
    covers = [];
    tvOpen = true;
  });
  afterEach(() => store.close());

  it("plays the song from the host's song start", async () => {
    const effects = await setUp([card('start', 1980), card('song', 1990)]);
    await game.set(setSettings(await game.get(), { songStart: 45 }));

    await effects.playTurn();

    expect(music.calls.at(-1)).toMatchObject({ action: 'play', trackUri: 'spotify:track:song', positionMs: 45_000 });
  });

  it('sets half of the volume, then plays the song from the song start', async () => {
    const effects = await setUp([card('start', 1980), card('song', 1990)]);

    await effects.playTurn();

    expect(music.calls).toEqual([
      { action: 'setVolume', deviceId: 'sonos-salon', percent: 35 },
      { action: 'play', deviceId: 'sonos-salon', trackUri: 'spotify:track:song', positionMs: 30_000 },
    ]);
  });

  it('keeps the song length the speaker reports, for the TV view', async () => {
    const effects = await setUp([card('start', 1980), card('song', 1990)]);
    const play = music.player.play;

    music.player.play = async (trackUri, deviceId) => {
      await play(trackUri, deviceId);

      return 225_000;
    };

    await effects.playTurn();

    expect((await turn()).durationMs).toBe(225_000);
  });

  it('keeps the known song length when a later play of the same Song reports none', async () => {
    const effects = await setUp([card('start', 1980), card('song', 1990)]);
    const lengths = [225_000, null];
    music.player.play = async () => lengths.shift() ?? null;

    await effects.playTurn();
    await effects.retryTurn();

    expect((await turn()).durationMs).toBe(225_000);
  });

  it('turns the volume up at the reveal without a new play call, and adds the cover', async () => {
    const effects = await setUp([card('start', 1980), card('song', 1990)]);
    await game.update((state) => reveal(giveAnswer(playingGame(state), 'p1', 1)));

    await effects.revealTurn();

    expect(music.calls).toEqual([{ action: 'setVolume', deviceId: 'sonos-salon', percent: 70 }]);
    expect(await turn()).toMatchObject({ cover: 'https://i.scdn.co/image/song' });
  });

  it('asks for no cover of a Song that has only a file', async () => {
    const onlyFile = { ...card('song', 1990), sources: { file: 'rock/song.mp3' } };
    const effects = await setUp([card('start', 1980), onlyFile]);
    await game.update((state) => reveal(giveAnswer(playingGame(state), 'p1', 1)));

    await effects.revealTurn();

    expect(covers).toEqual([]);
    expect(await turn()).toMatchObject({ cover: null, problem: null });
  });

  it('drops a cover that comes after "Next", and does not wait for it', async () => {
    let finish = (_address: string): void => undefined;
    const drop = jest.fn();
    const effects = await setUp([card('start', 1980), card('song', 1990), card('next', 1999)], {
      load: () => new Promise((resolve) => (finish = resolve)),
      isGone: () => false,
      drop,
    });
    await game.update((state) => reveal(giveAnswer(playingGame(state), 'p1', 1)));

    await effects.revealTurn();
    await game.update((state) => next(playingGame(state)));
    finish('/api/covers/after-next');
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(drop.mock.calls).toEqual([['/api/covers/after-next']]);
    expect((await turn()).step).toBe('placing');
  });

  it('keeps the first cover when a second search of the same Reveal ends after it', async () => {
    const answers: ((address: string | null) => void)[] = [];
    const effects = await setUp([card('start', 1980), card('song', 1990)], {
      load: () => new Promise((resolve) => void answers.push(resolve)),
      isGone: () => false,
      drop: () => undefined,
    });
    await game.update((state) => reveal(giveAnswer(playingGame(state), 'p1', 1)));

    await Promise.all([effects.loadCover(), effects.loadCover()]);
    answers[0]('/api/covers/first');
    await new Promise((resolve) => setTimeout(resolve, 20));
    answers[1]('/api/covers/second');
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(await turn()).toMatchObject({ cover: '/api/covers/first' });
  });

  it('plays the Spotify id of the sources, and swaps a Song that has only a file', async () => {
    const onlyFile = { ...card('fileSong', 1990), sources: { file: 'rock/song.mp3' } };
    const both = { ...card('nextSong', 1995), sources: { file: 'rock/next.mp3', spotifyId: 'realSpotifyId' } };
    const effects = await setUp([card('start', 1980), onlyFile, both]);

    await effects.playTurn();

    expect(music.calls.filter(({ action }) => action === 'play')).toMatchObject([
      { trackUri: 'spotify:track:realSpotifyId' },
    ]);
    expect((await turn()).card).toEqual(both);
  });

  it('does not turn the volume up for a song that "Next" already replaced (slow speaker)', async () => {
    const effects = await setUp([card('start', 1980), card('song', 1990), card('next', 1999)]);
    await game.update((state) => reveal(giveAnswer(playingGame(state), 'p1', 1)));
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));

    speaker = async () => {
      await gate;

      return SALON;
    };

    const revealing = effects.revealTurn();
    await game.update((state) => next(playingGame(state)));
    const playing = effects.playTurn();
    release();
    await Promise.all([revealing, playing]);

    expect(music.calls).toEqual([
      { action: 'setVolume', deviceId: 'sonos-salon', percent: 35 },
      { action: 'play', deviceId: 'sonos-salon', trackUri: 'spotify:track:next', positionMs: 30_000 },
    ]);
  });

  it('runs the music effects one after another: the old full volume comes before the new half volume', async () => {
    const effects = await setUp([card('start', 1980), card('song', 1990), card('next', 1999)]);
    await game.update((state) => reveal(giveAnswer(playingGame(state), 'p1', 1)));
    const setVolume = music.player.setVolume;

    music.player.setVolume = async (percent, deviceId) => {
      if (percent === 70) {
        await new Promise((resolve) => setTimeout(resolve, 30));
      }

      return setVolume(percent, deviceId);
    };

    const revealing = effects.revealTurn();
    await new Promise((resolve) => setTimeout(resolve, 5));
    await game.update((state) => next(playingGame(state)));
    await Promise.all([revealing, effects.playTurn()]);

    expect(music.calls.map((call) => (call.action === 'setVolume' ? call.percent : call.action))).toEqual([
      70,
      35,
      'play',
    ]);
  });

  it('skips a song Spotify cannot play and plays the next card for the same player', async () => {
    const effects = await setUp([card('start', 1980), card(UNAVAILABLE_ID, 1976), card('next', 1999)]);

    await effects.playTurn();

    expect(await turn()).toMatchObject({ playerId: 'p1', card: card('next', 1999), problem: null });
    expect(startedGame(await game.get()).table.droppedCards).toEqual([card(UNAVAILABLE_ID, 1976)]);
    expect(music.calls.filter(({ action }) => action === 'play')).toEqual([
      { action: 'play', deviceId: 'sonos-salon', trackUri: 'spotify:track:next', positionMs: 30_000 },
    ]);
  });

  it('stops after a few unplayable cards in a row and shows the problem', async () => {
    music.player.play = async () => {
      throw new MusicError('song-unavailable');
    };

    const effects = await setUp([card('start', 1980), ...Array.from({ length: 10 }, (_, i) => card(`bad-${i}`, 1990))]);

    await effects.playTurn();

    expect((await turn()).problem).toBe('song-unavailable');
    expect(startedGame(await game.get()).table.droppedCards.length).toBeLessThan(10);
  });

  it('keeps the card when the speaker is the problem, shows it, and clears it after a working retry', async () => {
    const effects = await setUp([card('start', 1980), card('song', 1990)]);

    speaker = async () => {
      throw new MusicError('speaker-offline');
    };

    await effects.playTurn();

    expect(await turn()).toMatchObject({ card: card('song', 1990), problem: 'speaker-offline' });
    expect(music.calls).toEqual([]);

    speaker = async () => SALON;
    await effects.playTurn();
    expect((await turn()).problem).toBeNull();
    expect(music.calls.at(-1)).toEqual({
      action: 'play',
      deviceId: 'sonos-salon',
      trackUri: 'spotify:track:song',
      positionMs: 30_000,
    });
  });

  describe('the retry after a Music problem', () => {
    const answered = (state: GameState) => giveAnswer(playingGame(state), 'p1', 1);

    const stealing = (state: GameState) => {
      const game = answered(state);

      return startSteal({ ...game, players: [...game.players, { ...game.players[0], id: 'p2' }] }, 0);
    };

    const revealed = (state: GameState) => reveal(answered(state));
    const DECK = [card('start', 1980), card('song', 1990), card('next', 1999)];
    const PLAY = { action: 'play', deviceId: 'sonos-salon', trackUri: 'spotify:track:song', positionMs: 30_000 };
    const volume = (percent: number) => ({ action: 'setVolume', deviceId: 'sonos-salon', percent });

    const failWith = (code: ConstructorParameters<typeof MusicError>[0]) => async (): Promise<never> => {
      throw new MusicError(code);
    };

    const withProblem = async (inStep: (state: GameState) => GameState, cards = DECK) => {
      const effects = await setUp(cards);
      await game.update((state) => setProblem(inStep(state), 'song', 'speaker-offline'));

      return effects;
    };

    const duringSpeakerSearch = (change: (state: GameState) => GameState): void => {
      speaker = async () => {
        speaker = async () => SALON;
        await game.update(change);

        return SALON;
      };
    };

    const steps = [
      { step: 'placing', inStep: (state: GameState) => state, percent: 35, cover: {} },
      { step: 'stealing', inStep: stealing, percent: 35, cover: {} },
      { step: 'revealed', inStep: revealed, percent: 70, cover: { cover: 'https://i.scdn.co/image/song' } },
    ];

    it.each(steps)('plays the Song from the Song start in the step $step, and the message goes away', async (row) => {
      const effects = await withProblem(row.inStep);

      await effects.retryTurn();

      expect(music.calls).toEqual([volume(row.percent), PLAY]);
      expect(await turn()).toMatchObject({ card: DECK[1], step: row.step, problem: null, ...row.cover });
    });

    it.each(steps)('shows the new problem when it fails again in the step $step', async ({ step, inStep, cover }) => {
      const effects = await withProblem(inStep);
      music.player.play = failWith('rate-limited');

      await effects.retryTurn();

      expect(await turn()).toMatchObject({ card: DECK[1], step, problem: 'rate-limited', ...cover });
    });

    it.each(steps.slice(1))(
      'keeps the Card and draws no Card when a Song cannot play in the step $step',
      async ({ step, inStep }) => {
        const effects = await withProblem(inStep);
        music.player.play = failWith('song-unavailable');

        await effects.retryTurn();

        expect(await turn()).toMatchObject({ card: DECK[1], step, problem: 'song-unavailable' });
        expect(startedGame(await game.get()).table.deck).toEqual([DECK[2]]);
      },
    );

    it('swaps a Song that cannot play for the next Card in the placing step', async () => {
      const effects = await withProblem((state) => state, [DECK[0], card(UNAVAILABLE_ID, 1976), DECK[2]]);

      await effects.retryTurn();

      expect(await turn()).toMatchObject({ card: DECK[2], step: 'placing', problem: null });
    });

    it('keeps the Card when the Answer comes before Spotify says that the Song cannot play', async () => {
      const effects = await withProblem((state) => state);

      music.player.play = async () => {
        await game.update(stealing);

        throw new MusicError('song-unavailable');
      };

      await effects.retryTurn();

      expect(await turn()).toMatchObject({ card: DECK[1], step: 'stealing', problem: 'song-unavailable' });
    });

    it('ends at the Reveal volume when the Reveal comes while the Song starts', async () => {
      const effects = await withProblem(stealing);
      const { play } = music.player;
      let revealing: Promise<void> | undefined;

      music.player.play = async (...args) => {
        await game.update((state) => reveal(playingGame(state)));
        revealing = effects.revealTurn();

        return play(...args);
      };

      await effects.retryTurn();
      await revealing;

      expect(music.calls).toEqual([volume(35), PLAY, volume(70)]);
      expect(await turn()).toMatchObject({ step: 'revealed', problem: null, cover: 'https://i.scdn.co/image/song' });
    });

    it('does not play the old Song when the next Turn comes while the speaker is asked', async () => {
      const effects = await withProblem(revealed);
      duringSpeakerSearch((state) => next(playingGame(state)));

      await effects.retryTurn();

      expect(music.calls).toEqual([]);
    });

    it('keeps the problem of the next Turn when the old Song played', async () => {
      const effects = await withProblem(revealed);

      music.player.play = async () => {
        await game.update((state) => setProblem(next(playingGame(state)), 'next', 'rate-limited'));

        return null;
      };

      await effects.retryTurn();

      expect(await turn()).toMatchObject({ card: DECK[2], step: 'placing', problem: 'rate-limited' });
    });

    it('plays nothing and keeps the problem when a Pause comes while the speaker is asked', async () => {
      const effects = await withProblem(stealing);
      duringSpeakerSearch((state) => setPaused(state, true));

      await effects.retryTurn();

      expect(music.calls).toEqual([]);
      expect((await turn()).problem).toBe('speaker-offline');
    });

    it('plays nothing when the game ended before it', async () => {
      const effects = await withProblem(revealed);
      await game.update((state) => finishGame(playingGame(state)));

      await effects.retryTurn();

      expect(music.calls).toEqual([]);
    });
  });

  it('turns an unexpected error into "failed", never a crash', async () => {
    const effects = await setUp([card('start', 1980), card('song', 1990)]);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);

    speaker = async () => {
      throw new TypeError('boom');
    };

    await expect(effects.playTurn()).resolves.toBeUndefined();

    expect((await turn()).problem).toBe('failed');
  });

  it('never plays or raises the volume while the game is paused', async () => {
    const effects = await setUp([card('start', 1980), card('song', 1990)]);
    await game.update((state: GameState) => setPaused(state, true));

    await effects.playTurn();
    await game.update((state: GameState) => setPaused(reveal(giveAnswer(setPaused(state, false), 'p1', 1)), true));
    await effects.revealTurn();

    expect(music.calls).toEqual([]);
  });

  it('stays silent when the host pauses while the speaker is being asked', async () => {
    const effects = await setUp([card('start', 1980), card('song', 1990)]);

    speaker = async () => {
      await game.update((state: GameState) => setPaused(state, true));

      return SALON;
    };

    await effects.playTurn();

    expect(music.calls).toEqual([]);
  });

  it('just plays the song on a speaker without volume control', async () => {
    const effects = await setUp([card('start', 1980), card('song', 1990)]);
    speaker = async () => ({ ...SALON, supportsVolume: false });

    await effects.playTurn();

    expect(music.calls).toEqual([
      { action: 'play', deviceId: 'sonos-salon', trackUri: 'spotify:track:song', positionMs: 30_000 },
    ]);
  });

  it('plays the new song from the start at half volume after a skip', async () => {
    const effects = await setUp([card('start', 1980), card('song', 1990), card('new', 2000)]);
    await effects.playTurn();
    music.calls.length = 0;
    await game.update((state) => skip(playingGame(state), 'p1'));

    await effects.playTurn();

    expect(music.calls).toEqual([
      { action: 'setVolume', deviceId: 'sonos-salon', percent: 35 },
      { action: 'play', deviceId: 'sonos-salon', trackUri: 'spotify:track:new', positionMs: 30_000 },
    ]);
  });

  it('plays no Background music while a game runs', async () => {
    const effects = await setUp([card('start', 1980), card('song', 1990)]);

    await effects.backgroundMusic.start();

    expect(music.calls).toEqual([]);
  });

  it('keeps a speaker problem of the Background music silent', async () => {
    const effects = await setUp([card('start', 1980), card('song', 1990)]);
    const lobby = await game.update(endGame);
    speaker = async () => Promise.reject(new MusicError('speaker-offline'));

    await effects.backgroundMusic.start();

    expect({ calls: music.calls, state: await game.get() }).toEqual({ calls: [], state: lobby });
  });

  it('plays no Background music song that was chosen before a preview took the speaker', async () => {
    const effects = await setUp([card('start', 1980), card('song', 1990)]);
    await game.update(endGame);

    await Promise.all([
      effects.backgroundMusic.start(),
      chosenSpeaker.playOverBackground(async () => ({ spotifyId: 'preview' })),
    ]);

    expect(music.calls).toEqual([
      { action: 'setVolume', deviceId: 'sonos-salon', percent: 70 },
      { action: 'play', deviceId: 'sonos-salon', trackUri: 'spotify:track:preview', positionMs: 0 },
    ]);
  });

  it('plays the song of a Turn at the Quiet volume after a preview, also when the caller did not end the preview', async () => {
    await setUp([card('start', 1980), card('song', 1990)]);
    const placing = await game.get();
    await game.update(endGame);
    await chosenSpeaker.playOverBackground(async () => ({ spotifyId: 'preview' }));
    await game.set(placing);
    music.calls.length = 0;

    await chosenSpeaker.playTurnMusic((turnMusic) => turnMusic.play({ spotifyId: 'song' }, { positionMs: 0 }));

    expect(music.calls).toEqual([
      { action: 'setVolume', deviceId: 'sonos-salon', percent: 35 },
      { action: 'play', deviceId: 'sonos-salon', trackUri: 'spotify:track:song', positionMs: 0 },
    ]);
  });

  it('gives the Quiet volume before the reveal, also when the song after a preview found the speaker offline', async () => {
    const effects = await setUp([card('start', 1980), card('song', 1990)]);
    const placing = await game.get();
    const revealed = reveal(giveAnswer(playingGame(placing), 'p1', 1));
    await game.update(endGame);
    await chosenSpeaker.playOverBackground(async () => ({ spotifyId: 'preview' }));
    await game.set(revealed);
    speaker = async () => Promise.reject(new MusicError('speaker-offline'));
    await effects.replaySong();
    speaker = async () => SALON;
    await game.set(placing);
    music.calls.length = 0;

    await effects.levelTurn();

    expect(music.calls).toEqual([{ action: 'setVolume', deviceId: 'sonos-salon', percent: 35 }]);
  });

  it('a Start while the speaker is asked for the Background music plays only the song of the turn', async () => {
    const effects = await setUp([card('start', 1980), card('song', 1990)]);
    const started = await game.get();
    await game.update(endGame);
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));

    speaker = async () => {
      await gate;

      return SALON;
    };

    const background = effects.backgroundMusic.start();
    await game.set(started);
    const playing = effects.playTurn();
    release();
    await Promise.all([background, playing]);

    expect(music.calls).toEqual([
      { action: 'setVolume', deviceId: 'sonos-salon', percent: 35 },
      { action: 'play', deviceId: 'sonos-salon', trackUri: 'spotify:track:song', positionMs: 30_000 },
    ]);
  });

  describe('the retry of the music', () => {
    const NOW = 0;
    const COVER = 'https://i.scdn.co/image/song';
    const STEPS: Record<string, (state: PlayingGame) => PlayingGame> = {
      'placing step': (state) => state,
      'Ask step': (state) => confirmSelection(state, 'p2', 1),
      'Answer step': (state) => answerAsk(confirmSelection(state, 'p2', 1), 'p2', true, NOW),
      'Steal window': (state) => startSteal(giveAnswer(state, 'p2', 1), NOW),
      Reveal: (state) => reveal(giveAnswer(state, 'p2', 1)),
    };
    const BEFORE_REVEAL = Object.keys(STEPS).filter((step) => step !== 'Reveal');

    const songFrom45 = (percent: number) => [
      { action: 'setVolume', deviceId: 'sonos-salon', percent },
      { action: 'play', deviceId: 'sonos-salon', trackUri: 'spotify:track:song', positionMs: 45_000 },
    ];

    const failWith = (code: MusicProblem) => {
      speaker = async () => Promise.reject(new MusicError(code));
    };

    const whenAsked = (change: (state: GameState) => GameState) => {
      speaker = async () => {
        speaker = async () => SALON;
        await game.update(change);

        return SALON;
      };
    };

    const withProblemIn = async (step: string, problem: MusicProblem | null = 'speaker-offline') => {
      const effects = await setUp([card('start', 1980), card('song', 1990)]);
      const cards = [card('start-1', 1980), card('start-2', 1985), card('song', 1990), card('next', 1999)];
      const started = setSettings(runningGame(lobby('Kasia', 'Ola'), cards), { songStart: 45 });
      await game.set(setProblem(STEPS[step](started), 'song', problem));

      return effects;
    };

    it.each([...BEFORE_REVEAL.map((step) => [step, 35] as const), ['Reveal', 70] as const])(
      '%s: plays the song from the song start at %i%% and clears the problem',
      async (step, percent) => {
        const effects = await withProblemIn(step);
        const before = await turn();

        await effects.retryTurn();

        expect(music.calls).toEqual(songFrom45(percent));
        expect(await turn()).toEqual({ ...before, problem: null, cover: step === 'Reveal' ? COVER : undefined });
      },
    );

    it.each(Object.keys(STEPS))('%s: a new problem replaces the old one', async (step) => {
      const effects = await withProblemIn(step);
      failWith('token-invalid');

      await effects.retryTurn();

      expect((await turn()).problem).toBe('token-invalid');
      expect(music.calls).toEqual([]);
    });

    it.each(['Steal window', 'Reveal'])('%s: keeps a Card that Spotify cannot play and says so', async (step) => {
      const effects = await withProblemIn(step);
      music.player.play = async () => Promise.reject(new MusicError('song-unavailable'));

      await effects.retryTurn();

      expect(await turn()).toMatchObject({ card: { songId: 'song' }, problem: 'song-unavailable' });
    });

    it('loads the cover in the Reveal also when the speaker still fails', async () => {
      const effects = await withProblemIn('Reveal');
      failWith('speaker-offline');

      await effects.retryTurn();

      expect(await turn()).toMatchObject({ problem: 'speaker-offline', cover: COVER });
    });

    it.each(Object.keys(STEPS))('%s: stays silent and keeps the problem in a paused game', async (step) => {
      const effects = await withProblemIn(step);
      const paused = await game.update((state) => setPaused(state, true));

      await effects.retryTurn();

      expect({ calls: music.calls, covers, state: await game.get() }).toEqual({ calls: [], covers: [], state: paused });
    });

    it.each(Object.keys(STEPS))('%s: stays silent when the host pauses while it waits', async (step) => {
      const effects = await withProblemIn(step);
      whenAsked((state) => setPaused(state, true));

      await effects.retryTurn();

      expect({ calls: music.calls, covers, problem: (await turn()).problem }).toEqual({
        calls: [],
        covers: [],
        problem: 'speaker-offline',
      });
    });

    it('plays at the Reveal volume when the Reveal comes while it waits', async () => {
      const effects = await withProblemIn('Steal window');
      whenAsked((state) => reveal(playingGame(state)));

      await effects.retryTurn();

      expect(music.calls).toEqual(songFrom45(70));
      expect(await turn()).toMatchObject({ problem: null, cover: COVER });
    });

    it('drops the old song when "Next" comes while it waits', async () => {
      const effects = await withProblemIn('Reveal');
      whenAsked((state) => next(playingGame(state)));

      await effects.retryTurn();

      expect({ calls: music.calls, covers }).toEqual({ calls: [], covers: [] });
    });

    it.each<[string, (state: GameState) => GameState]>([
      ['on the end screen', (state) => finishGame(playingGame(state))],
      ['in the Lobby', endGame],
      ['with no player left', (state) => removePlayer(removePlayer(state, 'p1'), 'p2')],
    ])('plays nothing %s, also when the game gets there while it waits', async (_place, change) => {
      const effects = await withProblemIn('Reveal');
      whenAsked(change);

      await effects.retryTurn();
      await effects.retryTurn();

      expect(music.calls).toEqual([]);
    });

    describe('when a TV opens', () => {
      it.each([...BEFORE_REVEAL.map((step) => [step, 35] as const), ['Reveal', 70] as const])(
        '%s: plays the song that had no TV at %i%%, once for two TVs',
        async (step, percent) => {
          const effects = await withProblemIn(step, 'no-screen');

          await Promise.all([effects.playForOpenedTv(), effects.playForOpenedTv()]);

          expect(music.calls).toEqual(songFrom45(percent));
          expect((await turn()).problem).toBeNull();
        },
      );

      it.each([null, 'speaker-offline', 'sound-blocked', 'failed'] as const)(
        'plays nothing when the problem is %s',
        async (problem) => {
          const effects = await withProblemIn('Reveal', problem);

          await effects.playForOpenedTv();

          expect(music.calls).toEqual([]);
          expect((await turn()).problem).toBe(problem);
        },
      );

      it.each<[string, (state: GameState) => GameState]>([
        ['in a Pause', (state) => setPaused(state, true)],
        ['on the end screen', (state) => finishGame(playingGame(state))],
        ['in the Lobby', endGame],
        ['with no player left', (state) => removePlayer(removePlayer(state, 'p1'), 'p2')],
      ])('plays nothing %s', async (_place, change) => {
        const effects = await withProblemIn('Reveal', 'no-screen');
        await game.update(change);

        await effects.playForOpenedTv();

        expect(music.calls).toEqual([]);
      });
    });
  });

  describe('the choice of another Speaker after a problem with a song that started', () => {
    it.each<[string, (effects: TurnEffects) => Promise<void>]>([
      [
        'the volume of the Reveal',
        async (effects) => {
          await game.update((state) => reveal(giveAnswer(playingGame(state), 'p1', 1)));
          await effects.revealTurn();
        },
      ],
      ['a jump forward', (effects) => effects.seekTurn(15_000)],
    ])('plays the song from its Song start after %s failed', async (_call, run) => {
      const effects = await setUp([card('start', 1980), card('song', 1990)]);
      await effects.playTurn();
      const offline = async () => Promise.reject(new MusicError('speaker-offline'));
      speaker = offline;
      await run(effects);
      expect((await turn()).problem).toBe('speaker-offline');
      speaker = async () => SALON;
      music.calls.length = 0;

      await effects.moveToPickedSpeaker();

      expect(music.calls.at(-1)).toEqual({
        action: 'play',
        deviceId: 'sonos-salon',
        trackUri: 'spotify:track:song',
        positionMs: 30_000,
      });
      expect((await turn()).problem).toBeNull();
    });
  });

  describe('Resume', () => {
    const songFromStart = [
      { action: 'setVolume', deviceId: 'sonos-salon', percent: 35 },
      { action: 'play', deviceId: 'sonos-salon', trackUri: 'spotify:track:song', positionMs: 30_000 },
    ];
    const pause = (paused: boolean) => game.update((state) => setPaused(state, paused));

    const failOnce = () => {
      speaker = async () => {
        speaker = async () => SALON;

        throw new MusicError('token-invalid');
      };
    };

    it('resumes a song that started, from where it stopped', async () => {
      const effects = await setUp([card('start', 1980), card('song', 1990)]);
      await effects.playTurn();
      music.calls.length = 0;

      await effects.pauseTurn();
      await effects.resumeTurn();

      expect(music.calls.map(({ action }) => action)).toEqual(['pause', 'resume']);
    });

    it('plays a song that never started, also when the pause worked', async () => {
      const effects = await setUp([card('start', 1980), card('song', 1990)]);
      failOnce();
      await effects.playTurn();
      await pause(true);
      await effects.pauseTurn();
      await effects.retryTurn();
      music.calls.length = 0;
      await pause(false);

      await effects.resumeTurn();

      expect(music.calls).toEqual(songFromStart);
      expect((await turn()).problem).toBeNull();
    });

    it('keeps the problem in the Pause, and clears it when the song resumes', async () => {
      const effects = await setUp([card('start', 1980), card('song', 1990)]);
      await effects.playTurn();
      failOnce();
      await effects.seekTurn(15_000);
      music.calls.length = 0;

      await effects.pauseTurn();
      expect((await turn()).problem).toBe('token-invalid');
      await effects.resumeTurn();

      expect((await turn()).problem).toBeNull();
      expect(music.calls.map(({ action }) => action)).toEqual(['pause', 'resume']);
    });

    it('plays the song of a Turn that started in the pause', async () => {
      const effects = await setUp([card('start', 1980), card('song', 1990)]);
      await pause(true);
      await effects.playTurn();
      await pause(false);

      await effects.resumeTurn();

      expect(music.calls).toEqual(songFromStart);
    });

    it('plays the song from its start when the host paused while a Replay song asked for the speaker', async () => {
      const effects = await setUp([card('start', 1980), card('song', 1990)]);
      await effects.playTurn();

      speaker = async () => {
        await pause(true);

        return SALON;
      };

      await effects.replaySong();
      speaker = async () => SALON;
      music.calls.length = 0;
      await pause(false);

      await effects.resumeTurn();

      expect(music.calls).toEqual(songFromStart);
    });

    it('plays the song again when the speaker refused the pause: the song may be over', async () => {
      const effects = await setUp([card('start', 1980), card('song', 1990)]);
      await effects.playTurn();
      music.calls.length = 0;
      music.player.pause = () => Promise.reject(new MusicError('speaker-restricted'));
      await effects.pauseTurn();

      await effects.resumeTurn();

      expect(music.calls).toEqual(songFromStart);
      expect((await turn()).problem).toBeNull();
    });
  });

  describe('stop of the Background music with no TV', () => {
    let release: () => void;

    const inLobbyWithSlowSpeaker = async () => {
      const effects = await setUp([card('start', 1980), card('song', 1990)]);
      const started = await game.get();
      await game.update(endGame);
      const gate = new Promise<void>((resolve) => (release = resolve));

      speaker = async () => {
        await gate;

        return SALON;
      };

      return { effects, started };
    };

    const songQueued = () => new Promise(setImmediate);

    it('pauses the speaker after a Background music song that still plays', async () => {
      const { effects } = await inLobbyWithSlowSpeaker();
      const background = effects.backgroundMusic.start();
      await songQueued();

      tvOpen = false;
      const stopping = chosenSpeaker.stopBackgroundMusic();
      release();
      await Promise.all([background, stopping]);

      expect(music.calls).toEqual([
        { action: 'setVolume', deviceId: 'sonos-salon', percent: 35 },
        { action: 'play', deviceId: 'sonos-salon', trackUri: 'spotify:track:background', positionMs: 0 },
        { action: 'pause', deviceId: 'sonos-salon' },
      ]);
    });

    it('plays no song of a start that was still running when the stop came', async () => {
      const { effects } = await inLobbyWithSlowSpeaker();
      const background = effects.backgroundMusic.start();

      tvOpen = false;
      const stopping = chosenSpeaker.stopBackgroundMusic();
      release();
      await Promise.all([background, stopping]);

      expect(music.calls).toEqual([{ action: 'pause', deviceId: 'sonos-salon' }]);
    });

    it('does not pause when a TV opens again while the stop waits', async () => {
      const { effects } = await inLobbyWithSlowSpeaker();
      const background = effects.backgroundMusic.start();
      await songQueued();

      tvOpen = false;
      const stopping = chosenSpeaker.stopBackgroundMusic();
      tvOpen = true;
      release();
      await Promise.all([background, stopping]);

      expect(music.calls.map(({ action }) => action)).toEqual(['setVolume', 'play']);
    });

    it('does not pause the song of the Turn when a Start comes while the stop waits', async () => {
      const { effects, started } = await inLobbyWithSlowSpeaker();
      const background = effects.backgroundMusic.start();
      await songQueued();

      tvOpen = false;
      const stopping = chosenSpeaker.stopBackgroundMusic();
      await game.set(started);
      const playing = effects.playTurn();
      release();
      await Promise.all([background, stopping, playing]);

      expect(music.calls).toEqual([
        { action: 'setVolume', deviceId: 'sonos-salon', percent: 35 },
        { action: 'play', deviceId: 'sonos-salon', trackUri: 'spotify:track:song', positionMs: 30_000 },
      ]);
    });

    it('only logs a speaker problem, with its code', async () => {
      await setUp([card('start', 1980), card('song', 1990)]);
      const lobby = await game.update(endGame);
      tvOpen = false;
      speaker = async () => Promise.reject(new MusicError('speaker-offline'));
      const logError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

      await expect(chosenSpeaker.stopBackgroundMusic()).resolves.toBeUndefined();

      expect({ calls: music.calls, state: await game.get() }).toEqual({ calls: [], state: lobby });
      expect(logError).toHaveBeenCalledWith(expect.any(String), 'speaker-offline');
    });
  });
});
