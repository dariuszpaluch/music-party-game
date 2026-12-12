// Dev entry (`pnpm dev`, run by tsx): the app with the Vite dev server inside. CSS changes apply without a reload,
// a TS change reloads the page. Not compiled by tsc: `vite` is ESM-only and the server tsconfig resolves CommonJS.

import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { createServer } from 'vite';
import { z } from 'zod';

import { config } from './config';
import { createMusicParty, joinUrl, logLine, LOOPBACK_HOST } from './main';
import { DEV_ASSETS } from './server/web/pageAssets';

/** The dev log: every request, game change and click of one dev session after another (nodemon restarts append). */
const LOG_FILE = path.resolve(__dirname, '../dev-logs/dev.log');
const TEXT_MAX = 200;
/** What the browser's click log sends (`frontend/app/clickLog.ts`). */
const clickSchema = z.object({
  screen: z.string().max(TEXT_MAX),
  name: z.string().max(TEXT_MAX),
  role: z.string().max(TEXT_MAX),
});

/**
 * Writes a line to the terminal and to the dev log file.
 * @param line - The text.
 */
const devLog = (line: string): void => {
  logLine(line);
  fs.appendFileSync(LOG_FILE, `${new Date().toISOString()} ${line}\n`);
};

/** Starts the app with Vite serving the browser code from `src/frontend`. */
const startDev = async (): Promise<void> => {
  fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });
  fs.appendFileSync(LOG_FILE, `START ${new Date().toISOString()}\n`);
  const app = createMusicParty(() => DEV_ASSETS, devLog);
  const { port } = config;
  const root = express();
  // The browser's click log (dev only): the screen and the name of what was clicked
  root.post('/api/dev/click', express.json(), (req, res) => {
    const click = clickSchema.safeParse(req.body);
    if (click.success) devLog(`click ${click.data.screen}: "${click.data.name}" (${click.data.role})`);
    res.status(click.success ? 204 : 400).end();
  });
  // Spotify sends the host back to 127.0.0.1: keep the browser there, so the page keeps one origin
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
    console.info(`  Host:    ${local}/admin`);
    console.info(`  Players: ${new URL('/', joinUrl() ?? local).href}`);
  });
};

startDev();
