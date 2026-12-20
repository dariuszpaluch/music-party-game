import express, { type Request } from 'express';
import QRCode from 'qrcode';

import type { JoinLink } from '../../shared/game';
import type { GameDocument } from '../game/gameStore';
import type { Hub } from '../realtime/hub';

const QR_COLORS = { dark: '#0E0F1A', light: '#F4F1EA' };

type HostRouteOptions = {
  game: GameDocument;
  hub: Hub;
  publicUrl?: string;
  /** Runs after the TV stream sent its first view. */
  afterTvOpen?: () => Promise<void>;
};

/** Always ends with a slash. */
export const joinUrlOf = (req: Request, publicUrl: string | undefined): string =>
  new URL('/', publicUrl ?? `${req.protocol}://${req.get('host')}`).href;

export const createHostRoutes = ({ game, hub, publicUrl, afterTvOpen = async () => undefined }: HostRouteOptions) => {
  const router = express.Router();
  router.get('/events', async (req, res) => {
    hub.open(req, res, { kind: 'tv' }, await game.get());
    await afterTvOpen();
  });
  router.get('/join', async (req, res) => {
    const url = joinUrlOf(req, publicUrl);
    const link: JoinLink = { url, qrSvg: await QRCode.toString(url, { type: 'svg', margin: 0, color: QR_COLORS }) };
    res.json(link);
  });

  return router;
};
