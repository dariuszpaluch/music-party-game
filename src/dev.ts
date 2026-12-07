// Dev entry (`pnpm dev`, run by tsx): the app with the Vite dev server inside. CSS changes apply without a reload,
// a TS change reloads the page. Not compiled by tsc: `vite` is ESM-only and the server tsconfig resolves CommonJS.
import http from 'http';
import path from 'path';
import { createServer } from 'vite';
import { appPort, createMusicParty } from './main';
import { DEV_ASSETS } from './server/web/pageAssets';

/** Starts the app with Vite serving the browser code from `src/frontend`. */
const startDev = async (): Promise<void> => {
  const app = createMusicParty(() => DEV_ASSETS);
  const server = http.createServer(app);
  const vite = await createServer({
    configFile: path.resolve(__dirname, '../vite.config.mts'),
    appType: 'custom',
    // The hot reload socket shares the HTTP server, so the CSP `connect-src 'self'` allows it
    server: { middlewareMode: true, hmr: { server } },
  });
  // After the app routes: Vite gets only what build/ cannot answer (/public/app/app.ts, /public/@vite/client...)
  app.use(vite.middlewares);
  const port = appPort();
  server.listen(port, () => console.info(`[Server] music-party UI: http://localhost:${port}/ (Vite dev)`));
};

startDev();
