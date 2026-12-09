// Dev entry (`pnpm dev`, run by tsx): the app with the Vite dev server inside. CSS changes apply without a reload,
// a TS change reloads the page. Not compiled by tsc: `vite` is ESM-only and the server tsconfig resolves CommonJS.

import express from 'express';
import http from 'http';
import path from 'path';
import { createServer } from 'vite';

import { appPort, createMusicParty, hostKeyFromEnv, joinUrl, LOOPBACK_HOST } from './main';
import { DEV_ASSETS } from './server/web/pageAssets';

/** Starts the app with Vite serving the browser code from `src/frontend`. */
const startDev = async (): Promise<void> => {
  const app = createMusicParty(() => DEV_ASSETS);
  const port = appPort();
  const root = express();
  // The host cookie belongs to one host name, and Spotify sends the host back to 127.0.0.1: keep the browser there
  root.use((req, res, next) => {
    if (req.hostname !== 'localhost') return next();
    res.redirect(307, `http://${LOOPBACK_HOST}:${port}${req.originalUrl}`);
  });
  root.use(app);
  const server = http.createServer(root);
  const vite = await createServer({
    configFile: path.resolve(__dirname, '../vite.config.mts'),
    appType: 'custom',
    // The hot reload socket shares the HTTP server, so the CSP `connect-src 'self'` allows it
    server: { middlewareMode: true, hmr: { server } },
  });
  // After the app routes: Vite gets only what build/ cannot answer (/public/app/app.ts, /public/@vite/client...)
  app.use(vite.middlewares);
  server.listen(port, () => {
    const local = `http://${LOOPBACK_HOST}:${port}`;
    console.info(`[Server] music-party UI (Vite dev)`);
    console.info(`  Host:    ${local}/host?key=${encodeURIComponent(hostKeyFromEnv())}`);
    console.info(`  Players: ${new URL('/', joinUrl() ?? local).href}`);
  });
};

startDev();
