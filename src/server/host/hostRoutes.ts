import express, { type Request } from 'express';
import QRCode from 'qrcode';

import type { JoinLink } from '../../shared/game';
import type { GameDocument } from '../game/gameStore';
import type { Hub } from '../realtime/hub';

/** Dark modules on the light card of the design: phones read dark-on-light codes best. */
const QR_COLORS = { dark: '#0E0F1A', light: '#F4F1EA' };

type HostRouteOptions = { game: GameDocument; hub: Hub; publicUrl?: string };

/**
 * The address phones open: MUSIC_PARTY_PUBLIC_URL, or the origin the host screen itself uses.
 * @param req - Request of the host screen.
 * @param publicUrl - MUSIC_PARTY_PUBLIC_URL, if set.
 * @returns the join URL with a trailing slash.
 */
export const joinUrlOf = (req: Request, publicUrl: string | undefined): string =>
  new URL('/', publicUrl ?? `${req.protocol}://${req.get('host')}`).href;

/**
 * Host API (mounted behind `requireHost`): the live view and the join link.
 * @param options - Game, hub and MUSIC_PARTY_PUBLIC_URL.
 * @returns the router.
 */
export const createHostRoutes = ({ game, hub, publicUrl }: HostRouteOptions) => {
  const router = express.Router();
  router.get('/events', async (req, res) => {
    hub.open(req, res, { kind: 'host' }, await game.get());
  });
  router.get('/join', async (req, res) => {
    const url = joinUrlOf(req, publicUrl);
    const link: JoinLink = { url, qrSvg: await QRCode.toString(url, { type: 'svg', margin: 0, color: QR_COLORS }) };
    res.json(link);
  });
  return router;
};
