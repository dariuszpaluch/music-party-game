import express, { type RequestHandler } from 'express';
import fs from 'fs';
import http from 'http';
import { constants } from 'http2';
import path from 'path';
import { createServer } from 'vite';
import { z } from 'zod';

import { config } from './config';
import { createMusicParty, joinUrl, logLine, LOOPBACK_HOST } from './main';
import { requestGuards } from './server/security/requestGuards';
import { DEV_ASSETS } from './server/web/pageAssets';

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

const redirectLocalhostToLoopback: RequestHandler = (req, res, next) => {
  if (req.hostname !== 'localhost') {
    return next();
  }

  res.redirect(constants.HTTP_STATUS_TEMPORARY_REDIRECT, `http://${LOOPBACK_HOST}:${config.port}${req.originalUrl}`);
};

const startDev = async (): Promise<void> => {
  fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });
  fs.appendFileSync(LOG_FILE, `START ${new Date().toISOString()}\n`);
  const app = createMusicParty(() => DEV_ASSETS, devLog);
  const { port } = config;
  const root = express();
  const clickGuards: RequestHandler[] = [
    ...requestGuards({ publicUrl: joinUrl(), loginUrl: config.loginUrl }),
    express.json(),
  ];

  const logClick: RequestHandler = (req, res) => {
    const click = clickSchema.safeParse(req.body);

    if (click.success) {
      devLog(`click ${click.data.screen}: "${click.data.name}" (${click.data.role})`);
    }

    res.status(click.success ? constants.HTTP_STATUS_NO_CONTENT : constants.HTTP_STATUS_BAD_REQUEST).end();
  };

  root.post('/api/dev/click', clickGuards, logClick);
  root.use(redirectLocalhostToLoopback);
  root.use(app);
  const server = http.createServer(root);
  const vite = await createServer({
    configFile: path.resolve(__dirname, '../vite.config.mts'),
    appType: 'custom',
    server: { middlewareMode: true, hmr: { server } },
  });
  app.use(vite.middlewares);
  server.listen(port, () => {
    const local = `http://${LOOPBACK_HOST}:${port}`;
    console.info(`[Server] music-party UI (Vite dev)`);
    console.info(`  Host:    ${local}/admin`);
    console.info(`  Players: ${new URL('/', joinUrl() ?? local).href}`);
  });
};

startDev();
