// Dev entry (`pnpm dev`, run by tsx): the app with the Vite dev server inside. CSS changes apply without a reload,
// a TS change reloads the page. Not compiled by tsc: `vite` is ESM-only and the server tsconfig resolves CommonJS.

import express, { type RequestHandler } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { createServer } from 'vite';
import { z } from 'zod';

import { config } from './config';
import { createMusicParty, joinUrl, logLine, LOOPBACK_HOST } from './main';
import { requestGuards } from './server/security/requestGuards';
import { DEV_ASSETS } from './server/web/pageAssets';

/** The dev log: every request, game change and click of one dev session after another (nodemon restarts append). */
const LOG_FILE = path.resolve(__dirname, '../dev-logs/dev.log');
const TEXT_MAX = 200;
const clickSchema = z.object({
  screen: z.string().max(TEXT_MAX),
  name: z.string().max(TEXT_MAX),
  role: z.string().max(TEXT_MAX),
});

const devLog = (line: string): void => {
  logLine(line);
  fs.appendFileSync(LOG_FILE, `${new Date().toISOString()} ${line}\n`);
};

const startDev = async (): Promise<void> => {
  fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });
  fs.appendFileSync(LOG_FILE, `START ${new Date().toISOString()}\n`);
  const app = createMusicParty(() => DEV_ASSETS, devLog);
  const { port } = config;
  const root = express();
  // This route is before the app, so it needs the same request guards the app has
  const clickGuards: RequestHandler[] = [
    ...requestGuards({ publicUrl: joinUrl(), loginUrl: config.loginUrl }),
    express.json(),
  ];

  const logClick: RequestHandler = (req, res) => {
    const click = clickSchema.safeParse(req.body);

    if (click.success) {
      devLog(`click ${click.data.screen}: "${click.data.name}" (${click.data.role})`);
    }

    res.status(click.success ? 204 : 400).end();
  };

  root.post('/api/dev/click', clickGuards, logClick);
  // Spotify sends the host back to 127.0.0.1: keep the browser there, so the page keeps one origin
  root.use((req, res, next) => {
    if (req.hostname !== 'localhost') {
      return next();
    }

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
    console.info(`  Host:    ${local}/admin`);
    console.info(`  Players: ${new URL('/', joinUrl() ?? local).href}`);
  });
};

startDev();
