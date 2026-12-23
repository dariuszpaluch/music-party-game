import express from 'express';
import { constants } from 'http2';

import { pwaManifest } from '../core';
import { hostKeyHeld } from '../security/hostKey';
import type { PageAssets } from './pageAssets';

const baseManifest = pwaManifest({
  name: 'Music Party',
  description: 'Muzyczna gra imprezowa: telewizor pokazuje planszę, gracze grają na telefonach',
  backgroundColor: '#0E0F1A',
});

export const pageManifest = {
  ...baseManifest,
  icons: [
    ...(baseManifest.icons as object[]),
    { src: '/public/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};

/**
 * The page of the phone (`/`) and of the TV (`/admin`). `/admin` without the host key answers 401 with the same page,
 * which then shows the key form. Any other path goes on to the next handler.
 */
export const createPageRoutes = ({
  version,
  pageAssets,
  hostKey,
}: {
  version: string;
  /** Runs at each request. */
  pageAssets: () => PageAssets;
  hostKey?: string;
}): express.Router => {
  const renderPage: express.RequestHandler = (_req, res) => res.render('index', { version, assets: pageAssets() });
  const page = express.Router();
  page.get('/', renderPage);
  page.get('/admin', (req, res, next) => {
    if (!hostKeyHeld(req, hostKey)) {
      res.status(constants.HTTP_STATUS_UNAUTHORIZED);
    }

    renderPage(req, res, next);
  });

  return page;
};
