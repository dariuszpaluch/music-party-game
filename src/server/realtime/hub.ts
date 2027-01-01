import { randomUUID } from 'crypto';
import type { Request, Response } from 'express';
import { constants } from 'http2';

import { PING_EVENT, PING_MS, VIEW_EVENT, type HostDataName, type HostDataVersions } from '../../shared/game';
import { SONG_FILE_EVENT, type SongFileEvent, type SongFilePlay } from '../../shared/music';
import type { Log } from '../game/gameLog';
import { findPlayer } from '../game/players';
import type { GameState } from '../game/state';
import { tvView, playerView } from '../game/views';
import { MAX_OPEN_STREAMS } from '../security/limits';

export type Viewer = { kind: 'tv' } | { kind: 'player'; playerId: string };
type Client = Viewer & { streamId: string };

export type Hub = {
  open: (req: Request, res: Response, viewer: Viewer, state: GameState) => void;
  publish: (state: GameState) => void;
  /** Tells the TVs that the song of the Turn plays from its Song start now. */
  showNewSongPlay: () => void;
  /** Tells every open TV and the Phone host to read this host data again. Call it after the save. */
  showHostDataChange: (...changed: HostDataName[]) => void;
  /** Sends the `songFile` of now to every open TV. */
  showSongFile: () => void;
  hasTv: () => boolean;
  /** The `tvId` of each open TV stream. */
  openTvs: () => string[];
};

export type HubOptions = {
  /** In ms. */
  now?: () => number;
  log?: Log;
  maxStreams?: number;
  /** How long a phone may hold no stream before its player is an Away player, in ms. */
  awayAfterMs?: number;
  /** The Song file that the TVs play now, null for silence. A TV gets it when it opens. Default: always silence. */
  songFile?: () => SongFilePlay | null;
  /** Runs when a TV stream closes, before `onLastTvLeft`. */
  onTvLeft?: () => void;
  /** Runs when the last open TV stream closes. */
  onLastTvLeft?: () => void;
};

// A browser drops an event with no data, and a comment line never reaches the page.
const PING = `event: ${PING_EVENT}\ndata: 1\n\n`;
const RECONNECT_RETRY_MS = 2_000;
const AWAY_AFTER_MS = 60_000;

export const createHub = ({
  now = Date.now,
  log = () => undefined,
  maxStreams = MAX_OPEN_STREAMS,
  awayAfterMs = AWAY_AFTER_MS,
  songFile = () => null,
  onTvLeft = () => undefined,
  onLastTvLeft = () => undefined,
}: HubOptions = {}): Hub => {
  const clients = new Map<Response, Client>();
  /** The phone players with no stream who are not Away players yet, each with the timeout that makes it one. */
  const leaving = new Map<string, ReturnType<typeof setTimeout>>();
  const away = new Set<string>();
  /** The game of the last `open` or `publish`: a timeout has no other game to show. */
  let latest: GameState | undefined;
  let songPlayId: string | null = null;
  const hostDataChanges: Record<HostDataName, number> = { collections: 0, music: 0 };

  const hostDataVersionsOf = (streamId: string): HostDataVersions => ({
    collections: `${streamId}-${hostDataChanges.collections}`,
    music: `${streamId}-${hostDataChanges.music}`,
  });

  const send = (res: Response, viewer: Client, state: GameState): void => {
    const view =
      viewer.kind === 'tv'
        ? tvView(state, now(), {
            isAway: (playerId) => away.has(playerId),
            songPlayId,
            hostDataVersions: hostDataVersionsOf(viewer.streamId),
          })
        : playerView(state, viewer.playerId, {
            nowMs: now(),
            hostDataVersions: hostDataVersionsOf(viewer.streamId),
          });

    if (!view) {
      clients.delete(res);

      return void res.end();
    }

    res.write(`event: ${VIEW_EVENT}\ndata: ${JSON.stringify(view)}\n\n`);
  };

  const sendTvs = (state: GameState): void =>
    clients.forEach((viewer, res) => {
      if (viewer.kind === 'tv') {
        send(res, viewer, state);
      }
    });

  const sendTvsLatest = (): void => {
    if (latest) {
      sendTvs(latest);
    }
  };

  const sendHostsLatest = (): void => {
    if (!latest) {
      return;
    }

    const state = latest;
    sendTvs(state);
    clients.forEach((viewer, res) => {
      if (viewer.kind === 'player' && viewer.playerId === state.settings.phoneHost) {
        send(res, viewer, state);
      }
    });
  };

  const sendSongFile = (res: Response, tvId: string): void => {
    const play = songFile();
    const event: SongFileEvent = play && { ...play, tvId };
    res.write(`event: ${SONG_FILE_EVENT}\ndata: ${JSON.stringify(event)}\n\n`);
  };

  const openTvs = (): string[] =>
    [...clients.values()].filter(({ kind }) => kind === 'tv').map(({ streamId }) => streamId);

  const hasTv = (): boolean => openTvs().length > 0;

  const hasStream = (playerId: string): boolean =>
    [...clients.values()].some((viewer) => viewer.kind === 'player' && viewer.playerId === playerId);

  const startAbsence = (playerId: string): void => {
    const timeout = setTimeout(() => {
      leaving.delete(playerId);
      away.add(playerId);
      sendTvsLatest();
    }, awayAfterMs);
    // The process must not wait for this timeout at shutdown.
    leaving.set(playerId, timeout.unref());
  };

  /** Returns true when the player was an Away player. */
  const endAbsence = (playerId: string): boolean => {
    clearTimeout(leaving.get(playerId));
    leaving.delete(playerId);

    return away.delete(playerId);
  };

  /** Starts the absence of each phone player with no stream, and ends the absence of a player who left the game. */
  const followPlayers = (state: GameState): void => {
    latest = state;
    const phonePlayers = new Set(state.players.filter(({ phone }) => phone).map(({ id }) => id));
    [...leaving.keys(), ...away].filter((id) => !phonePlayers.has(id)).forEach(endAbsence);
    phonePlayers.forEach((id) => {
      if (!hasStream(id) && !leaving.has(id) && !away.has(id)) {
        startAbsence(id);
      }
    });
  };

  return {
    open: (req, res, viewer, state) => {
      if (clients.size >= maxStreams) {
        log(`stream refused: ${clients.size} are open`);

        return void res.status(constants.HTTP_STATUS_SERVICE_UNAVAILABLE).json({ error: 'busy' });
      }

      res.writeHead(constants.HTTP_STATUS_OK, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.write(`retry: ${RECONNECT_RETRY_MS}\n\n`);
      const streamId = randomUUID();
      const client: Client = { ...viewer, streamId };
      clients.set(res, client);
      followPlayers(state);

      if (viewer.kind === 'player' && endAbsence(viewer.playerId)) {
        sendTvs(state);
      }

      send(res, client, state);

      if (viewer.kind === 'tv') {
        sendSongFile(res, streamId);
      }

      const screen =
        viewer.kind === 'tv' ? 'TV' : `phone of ${findPlayer(state, viewer.playerId)?.name ?? 'a removed player'}`;
      log(`${screen} connected (${clients.size} open)`);
      const ping = setInterval(() => res.write(PING), PING_MS);
      req.on('close', () => {
        clearInterval(ping);
        clients.delete(res);
        log(`${screen} left (${clients.size} open)`);

        if (latest) {
          followPlayers(latest);
        }

        if (viewer.kind !== 'tv') {
          return;
        }

        onTvLeft();

        if (!hasTv()) {
          onLastTvLeft();
        }
      });
    },
    publish: (state) => {
      followPlayers(state);
      clients.forEach((viewer, res) => send(res, viewer, state));
    },
    showNewSongPlay: () => {
      songPlayId = randomUUID();
      sendTvsLatest();
    },
    showHostDataChange: (...changed) => {
      changed.forEach((name) => {
        hostDataChanges[name] += 1;
      });
      sendHostsLatest();
    },
    showSongFile: () =>
      clients.forEach((viewer, res) => {
        if (viewer.kind === 'tv') {
          sendSongFile(res, viewer.streamId);
        }
      }),
    hasTv,
    openTvs,
  };
};
