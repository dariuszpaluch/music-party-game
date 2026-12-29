import { createServer, type Server, type ServerResponse } from 'http';
import type { AddressInfo } from 'net';

import { openTvWithSound } from './songFileTv';

const PLAY = 'event: song-file\ndata: {"playId":"made-up","tvId":"tv"}';
const LOST = 'simulator: the TV lost its Song file events';

describe('the made-up TV page of the simulator', () => {
  let server: Server;
  let stream: ServerResponse;
  let reportStatus: number;
  let reports: number;
  let closing: AbortController;

  const open = async () => {
    const { port } = server.address() as AddressInfo;

    return openTvWithSound(`http://127.0.0.1:${port}`, closing.signal);
  };

  const wait = (): Promise<unknown> => new Promise((resolve) => setTimeout(resolve, 50));

  beforeEach(async () => {
    reportStatus = 204;
    reports = 0;
    closing = new AbortController();
    server = createServer((req, res) => {
      if (req.method === 'POST') {
        reports += 1;
        res.writeHead(reportStatus).end();

        return;
      }

      stream = res;
      res.write(`${PLAY}\n\n`);
    });
    await new Promise<void>((resolve) => void server.listen(0, '127.0.0.1', resolve));
  });
  afterEach(async () => {
    closing.abort();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  it.each([204, 404])('gives the events when the app answers a report with %i', async (status) => {
    reportStatus = status;
    const events = await open();
    await wait();

    expect({ events: events(), reports }).toEqual({ events: `${PLAY}\n`, reports: 1 });
  });

  it.each([
    ['the stream breaks', () => stream.destroy()],
    ['the stream ends', () => stream.end()],
  ])('throws when %s', async (_what, breakStream) => {
    const events = await open();
    await wait();
    breakStream();
    await wait();

    expect(events).toThrow(LOST);
  });

  it('throws when the app refuses a report', async () => {
    reportStatus = 500;
    const events = await open();
    await wait();

    expect(events).toThrow(LOST);
  });

  it('keeps the events when the stream closes with the app', async () => {
    const events = await open();
    await wait();
    closing.abort();
    stream.destroy();
    await wait();

    expect(events()).toBe(`${PLAY}\n`);
  });
});
