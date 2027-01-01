/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import { DICTIONARY } from '../shared/i18n';
import type { ActionResult } from '../shared/useAction';
import { mount } from '../testing/mount';
import { HostControlsContext, type HostControls, type HostedGame, type TvControls } from './hostControls';
import { useHostActions, useHostActionsFor, type HostActionGroup, type HostActions } from './useHostActions';

const t = DICTIONARY.pl;
const IN_GAME = {
  turnId: 't7',
  next: { kind: 'turn', playerId: 'p2' },
  canOmitSong: true,
  isNobodyLeft: false,
  paused: false,
} as const satisfies HostedGame;
const TV: TvControls = { t, sender: 'tv', game: IN_GAME };
const PHONE_HOST: HostControls = { t, game: IN_GAME, sender: 'phoneHost', playerKey: 'key-1' };
const JSON_TYPE = { 'Content-Type': 'application/json' };

/** Never called: the typecheck of the tests fails when one of these lines compiles. */
export const wrongCalls = (phoneHost: HostActions<'phoneHost'>, tv: HostActions<'tv'>): void => {
  // @ts-expect-error a wrong name
  void tv.omitSnog();
  // @ts-expect-error a wrong field
  void tv.verdict({ acepted: true });
  // @ts-expect-error a field of another Move
  void tv.omitSong({ position: 1 });
  // @ts-expect-error the hook adds the Turn
  void tv.verdict({ accepted: true, turnId: 't7' });
  // @ts-expect-error a Move of the TV only
  void phoneHost.stopAutoAdvance();
  // @ts-expect-error Replay song is only for the TV
  void phoneHost.replaySong();
  // @ts-expect-error only the TV chooses the Phone host
  void phoneHost.changeSettings({ phoneHost: 'p2' });
};

let fetchMock: jest.Mock;
beforeEach(() => {
  fetchMock = jest.fn().mockResolvedValue({ ok: true });
  Object.assign(globalThis, { fetch: fetchMock });
});

const refuseWith = (error: string): void =>
  void fetchMock.mockResolvedValue({ ok: false, json: async () => ({ error }) });

const mountGroup = <Group,>(useGroup: () => Group, controls: HostControls): (() => Group) => {
  let group: Group | undefined;

  const Probe = () => {
    group = useGroup();

    return null;
  };

  mount(
    <HostControlsContext.Provider value={controls}>
      <Probe />
    </HostControlsContext.Provider>,
  );

  return () => group as Group;
};

const mountTv = (controls = TV): (() => HostActionGroup<'tv'>) =>
  mountGroup(() => useHostActionsFor(controls), controls);

const resultOf = async (send: () => Promise<ActionResult>): Promise<ActionResult> => {
  let result: ActionResult | undefined;
  await act(async () => {
    result = await send();
  });

  return result as ActionResult;
};

const sentTo = (): [string, unknown] => {
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];

  return [url, JSON.parse(String(init.body))];
};

describe('the host actions', () => {
  it.each<[string, (tv: HostActions<'tv'>) => Promise<ActionResult>, string, object]>([
    ['next', (tv) => tv.next(), 'next', {}],
    ['stopAutoAdvance', (tv) => tv.stopAutoAdvance(), 'stop-auto-advance', {}],
    ['omitSong', (tv) => tv.omitSong(), 'omit-song', {}],
    ['verdict', (tv) => tv.verdict({ accepted: true }), 'verdict', { accepted: true }],
    ['hostConfirm', (tv) => tv.hostConfirm({ position: 2 }), 'host-play/confirm', { position: 2 }],
    [
      'hostAnswer',
      (tv) => tv.hostAnswer({ position: 1, title: 'Hey Jude', artist: '', mode: 'voice' }),
      'host-play/answer',
      { position: 1, title: 'Hey Jude', artist: '', mode: 'voice' },
    ],
    ['hostClaimSteal', (tv) => tv.hostClaimSteal({ playerId: 'p2' }), 'host-play/steal/claim', { playerId: 'p2' }],
    [
      'hostConfirmSteal',
      (tv) => tv.hostConfirmSteal({ playerId: 'p2', position: 0 }),
      'host-play/steal',
      { playerId: 'p2', position: 0 },
    ],
    ['hostCloseStealWindow', (tv) => tv.hostCloseStealWindow(), 'host-play/end-steal', {}],
  ])('adds the Turn to %s', async (_name, send, address, data) => {
    const tv = mountTv();

    await expect(resultOf(() => send(tv().actions))).resolves.toBe('accepted');

    expect(sentTo()).toEqual([`/api/host/game/${address}`, { ...data, turnId: 't7' }]);
  });

  it.each<[string, (tv: HostActions<'tv'>) => Promise<ActionResult>, string, object]>([
    ['hostTrade', (tv) => tv.hostTrade({ playerId: 'p2' }), 'host-play/trade', { playerId: 'p2' }],
    ['pause', (tv) => tv.pause(), 'pause', {}],
    ['resume', (tv) => tv.resume(), 'resume', {}],
    ['seek', (tv) => tv.seek(), 'seek', {}],
    ['retry', (tv) => tv.retry(), 'retry', {}],
    ['undo', (tv) => tv.undo({ move: 'trade', depth: 1 }), 'undo', { move: 'trade', depth: 1 }],
    ['startIntro', (tv) => tv.startIntro(), 'start-intro', {}],
    ['stopIntro', (tv) => tv.stopIntro({ introId: 'i1' }), 'stop-intro', { introId: 'i1' }],
    ['startGame', (tv) => tv.startGame({ introId: 'i1' }), 'start', { introId: 'i1' }],
    ['endGame', (tv) => tv.endGame(), 'end-game', {}],
    ['replaySong', (tv) => tv.replaySong(), 'replay-song', {}],
    ['changeTarget', (tv) => tv.changeTarget({ target: 12 }), 'target', { target: 12 }],
    [
      'changeSettings',
      (tv) => tv.changeSettings({ times: { steal: 15 }, phoneHost: null }),
      'settings',
      { times: { steal: 15 }, phoneHost: null },
    ],
  ])('sends %s with no Turn, also in a game', async (_name, send, address, data) => {
    const tv = mountTv();

    await expect(resultOf(() => send(tv().actions))).resolves.toBe('accepted');

    expect(sentTo()).toEqual([`/api/host/game/${address}`, data]);
  });

  it('throws for a Move that names a Turn outside a game, and the next action still goes out', async () => {
    const tv = mountTv({ ...TV, game: null });

    await act(async () => expect(tv().actions.omitSong()).rejects.toThrow('omitSong'));
    expect(fetchMock).not.toHaveBeenCalled();

    await expect(resultOf(() => tv().actions.startIntro())).resolves.toBe('accepted');
  });

  it('sends the actions of the Phone host to its own address, with the Player key', async () => {
    const phoneHost = mountGroup(useHostActions, PHONE_HOST);

    await resultOf(() => phoneHost().actions.next());
    await resultOf(() => phoneHost().actions.addPlayer({ name: 'Babcia' }));
    await resultOf(() => phoneHost().actions.removePlayer({ playerId: 'p/2' }));

    const headers = { ...JSON_TYPE, 'X-Player-Key': 'key-1' };
    expect(fetchMock.mock.calls).toEqual([
      ['/api/player/phone-host/game/next', { method: 'POST', headers, body: '{"turnId":"t7"}' }],
      ['/api/player/phone-host/players', { method: 'POST', headers, body: '{"name":"Babcia"}' }],
      ['/api/player/phone-host/players/p%2F2', { method: 'DELETE', headers: { 'X-Player-Key': 'key-1' } }],
    ]);
  });

  it('gives `refused` and keeps the code of the server until the next action', async () => {
    const tv = mountTv();
    refuseWith('stale-turn');

    await expect(resultOf(() => tv().actions.next())).resolves.toBe('refused');
    expect(tv().problem).toBe('stale-turn');

    fetchMock.mockResolvedValue({ ok: true });
    await expect(resultOf(() => tv().actions.pause())).resolves.toBe('accepted');
    expect(tv().problem).toBeNull();
  });

  it('gives `refused` when offline', async () => {
    const tv = mountTv();
    fetchMock.mockRejectedValue(new Error('offline'));

    await expect(resultOf(() => tv().actions.pause())).resolves.toBe('refused');
    expect(tv().problem).toBe('failed');
  });

  it('gives `busy` and sends nothing while another action of the group is in flight', async () => {
    const tv = mountTv();
    let answer: (res: unknown) => void = () => undefined;
    fetchMock.mockImplementation(() => new Promise((resolve) => (answer = resolve)));

    let first: Promise<ActionResult> | undefined;
    await act(async () => {
      first = tv().actions.next();
    });
    expect(tv().sending).toBe(true);
    await expect(resultOf(() => tv().actions.pause())).resolves.toBe('busy');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => answer({ ok: true }));
    await expect(first).resolves.toBe('accepted');
    expect(tv().sending).toBe(false);
  });

  it('sends every change of a setting, also while another one is in flight', async () => {
    const tv = mountTv();
    fetchMock.mockImplementation(() => new Promise(() => undefined));

    await act(async () => {
      void tv().actions.changeSettings({ songStart: 45 });
      void tv().actions.changeTarget({ target: 12 });
      void tv().actions.changeSettings({ answerMode: 'voice' });
    });

    expect(fetchMock.mock.calls.map(([, { body }]) => JSON.parse(body))).toEqual([
      { songStart: 45 },
      { target: 12 },
      { answerMode: 'voice' },
    ]);
    expect(tv().sending).toBe(false);
  });

  it.each([
    ['name-taken', { joinProblem: 'name-taken', problem: 'failed' }],
    ['no-player', { joinProblem: 'failed', problem: 'no-player' }],
  ])('reads the code %s for a new player and for a removal', async (code, problems) => {
    const tv = mountTv();
    refuseWith(code);

    await resultOf(() => tv().actions.addPlayer({ name: 'Ola' }));
    await resultOf(() => tv().actions.removePlayer({ playerId: 'p2' }));

    expect({ joinProblem: tv().joinProblem, problem: tv().problem }).toEqual(problems);
  });
});

describe('what is possible now', () => {
  const blockedOf = ({ can }: HostActionGroup<'tv'>): string[] =>
    Object.entries(can)
      .filter(([, isPossible]) => !isPossible)
      .map(([name]) => name)
      .sort();

  it.each<[string, Partial<HostedGame>, string[]]>([
    ['a running game', {}, []],
    [
      'a Pause',
      { paused: true, canOmitSong: false },
      [
        'changeTarget',
        'hostAnswer',
        'hostClaimSteal',
        'hostCloseStealWindow',
        'hostConfirm',
        'hostConfirmSteal',
        'hostTrade',
        'next',
        'omitSong',
        'replaySong',
        'retry',
        'seek',
        'startGame',
        'startIntro',
        'stopIntro',
        'undo',
      ],
    ],
    ['no Card left to draw', { canOmitSong: false }, ['omitSong']],
    ['nobody left', { next: { kind: 'nobody' }, isNobodyLeft: true }, ['next', 'replaySong', 'retry', 'seek']],
    [
      'nobody left and no Card left to draw',
      { next: { kind: 'end' }, isNobodyLeft: true, canOmitSong: false },
      ['omitSong', 'replaySong', 'retry', 'seek'],
    ],
    ['a Next that ends the game', { next: { kind: 'end' } }, []],
  ])('blocks the right actions: %s', (_name, now, blocked) => {
    expect(blockedOf(mountTv({ ...TV, game: { ...IN_GAME, ...now } })())).toEqual(blocked);
  });

  it('blocks every Move of the Host when no game runs', () => {
    expect(blockedOf(mountTv({ ...TV, game: null })())).toEqual([
      'hostAnswer',
      'hostClaimSteal',
      'hostCloseStealWindow',
      'hostConfirm',
      'hostConfirmSteal',
      'hostTrade',
      'next',
      'omitSong',
      'stopAutoAdvance',
      'verdict',
    ]);
  });
});

describe('a host control on a screen that does not say who sends', () => {
  it('throws at once', () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    const NoSender = () => {
      useHostActions();

      return null;
    };

    expect(() => mount(<NoSender />)).toThrow('it has no sender');
    consoleError.mockRestore();
  });
});
