import {
  test as base,
  expect,
  type APIRequestContext,
  type BrowserContext,
  type Locator,
  type Page,
} from '@playwright/test';

import type { Seat } from '../src/shared/game';
import { TENANT_COOKIE } from './constants';

const HOST_VIEWPORT = { width: 1440, height: 810 };
// Expected browser messages: a refused join or a gone seat answers 4xx, and a cut live stream (Wi-Fi loss)
// fails its request (Chromium: ERR_*, WebKit: "Connection terminated"); the browser logs both as errors.
// WebKit also logs the Android viewport key `interactive-widget` as an error.
const IGNORED_CONSOLE = [
  /status of 4\d\d/,
  /ERR_INCOMPLETE_CHUNKED_ENCODING|ERR_INTERNET_DISCONNECTED|Connection terminated unexpectedly/,
  /interactive-widget/,
  // WebKit: a request that fails while a phone is offline (the live stream, which the browser retries)
  /Failed to load resource: WebKit encountered an internal error/,
];
// WebKit reports a fetch that a reload cancels, or that fails while the phone is offline, as a page error, although the
// app catches it. Setup steps reload the host screen right after its first view, while the settings requests are in
// flight. A test that ends right after the join leaves the phone's `/api/avatars` request open too.
const CANCELLED_FETCH = /\/api\/((host|player)\/[\w-]+|avatars)(\?.*)? due to access control checks\.$/;

export type Party = {
  /** Opens the host screen through the host link in its own 1440x810 browser context. */
  openHost: () => Promise<Page>;
  joinByApi: (name: string) => Promise<Seat>;
  openPhone: () => Promise<Page>;
  dropStreams: () => Promise<void>;
  /** Sets the steal window of the next lock-in (0 = none), so a long game waits only where it steals. */
  setStealMs: (ms: number) => Promise<void>;
  endStealWindow: () => Promise<void>;
  /** Ends the running clock of the turn now (the gap pick: the card drops; the title step: the gap is locked with no answer). Turn clocks never run out by themselves in a test. */
  endClock: () => Promise<void>;
  /** Lets the held card data requests of a link-only deck answer (`test.use({ decks: 'link-only' })`). */
  releaseTracks: () => Promise<void>;
};

/**
 * A steal window that does not end by itself in a test: the test ends it with `party.endStealWindow()` after its
 * clicks, so a slow phone never races the reveal.
 */
export const OPEN_STEAL_MS = 600_000;

const watch = (page: Page, problems: string[]): void => {
  page.on('pageerror', (error) => {
    if (CANCELLED_FETCH.test(error.message)) {
      return;
    }

    problems.push(`page error: ${error.message}`);
  });
  page.on('console', (message) => {
    if (message.type() !== 'error' || IGNORED_CONSOLE.some((ignored) => ignored.test(message.text()))) {
      return;
    }

    problems.push(`console error: ${message.text()} (${message.location().url})`);
  });
  page.on('response', (response) => {
    if (response.status() >= 500) {
      problems.push(`${response.status()} ${response.url()}`);
    }
  });
};

const postJoin = async (request: APIRequestContext, name: string): Promise<Seat> => {
  const res = await request.post('/api/join', { data: { name } });
  expect(res.ok(), `join ${name}`).toBe(true);

  return (await res.json()) as Seat;
};

/** Page script: presses "Dalej" of the reveal show as soon as it is on the screen. */
const skipRevealShow = (): void => {
  new MutationObserver(() => document.querySelector<HTMLElement>('[data-testid="reveal-skip"]')?.click()).observe(
    document,
    { childList: true, subtree: true },
  );
};

export const test = base.extend<{
  party: Party;
  stealMs: number;
  seed: number;
  covers: boolean;
  motion: boolean;
  stillShow: boolean;
  decks: 'fixtures' | 'link-only';
}>({
  // Length of the steal window of the test's game: 0 = none (a lock-in reveals at once); `test.use({ stealMs })` sets it
  stealMs: [0, { option: true }],
  // Fixes the deck order and the turn order of the game (a script needs known cards); 0 = random
  seed: [0, { option: true }],
  // Gives every revealed track a cover URL on the test server
  covers: [false, { option: true }],
  // The host screen plays its animations (the reveal show). Off by default: the show covers the screen for seconds and
  // the other specs go straight to the turn summary, as a TV with reduced motion does
  motion: [false, { option: true }],
  // Under reduced motion the show stands still for 4 s. The host page presses its "Dalej" at once, unless a spec
  // looks at the still show (`stillShow`) or at the moving one (`motion`)
  stillShow: [false, { option: true }],
  // `link-only`: the decks folder holds one deck with only Spotify links, and its card data waits for `releaseTracks`
  decks: ['fixtures', { option: true }],
  party: async ({ page, browser, baseURL, stealMs, seed, covers, motion, stillShow, decks }, use, testInfo) => {
    const url = baseURL ?? '';
    const created = await page.request.post(
      `/__e2e/tenants?stealMs=${stealMs}&seed=${seed}&covers=${covers ? 1 : 0}&decks=${decks}`,
    );
    const { id } = (await created.json()) as { id: string };
    const cookie = { name: TENANT_COOKIE, value: id, url };
    const problems: string[] = [];
    const contexts: BrowserContext[] = [];
    let host: BrowserContext | undefined;

    await page.context().addCookies([cookie]);
    watch(page, problems);

    const hostContext = async (): Promise<BrowserContext> => {
      if (host) {
        return host;
      }

      host = await browser.newContext({
        baseURL: url,
        viewport: HOST_VIEWPORT,
        locale: 'pl-PL',
        reducedMotion: motion ? 'no-preference' : 'reduce',
      });
      await host.addCookies([cookie]);

      if (!motion && !stillShow) {
        await host.addInitScript(skipRevealShow);
      }

      contexts.push(host);

      return host;
    };

    await use({
      openHost: async () => {
        const hostPage = await (await hostContext()).newPage();
        watch(hostPage, problems);
        await hostPage.goto('/admin');

        return hostPage;
      },
      joinByApi: async (name) => postJoin((await hostContext()).request, name),
      openPhone: async () => {
        const { viewport, userAgent, isMobile, hasTouch, deviceScaleFactor, locale } = testInfo.project.use;
        const context = await browser.newContext({
          baseURL: url,
          viewport,
          userAgent,
          isMobile,
          hasTouch,
          deviceScaleFactor,
          locale,
        });
        await context.addCookies([cookie]);
        contexts.push(context);
        const phone = await context.newPage();
        watch(phone, problems);
        await phone.goto('/');

        return phone;
      },
      dropStreams: async () => {
        expect((await page.request.post('/__e2e/streams/drop')).ok(), 'streams dropped').toBe(true);
      },
      setStealMs: async (ms) => {
        expect((await page.request.post(`/__e2e/steal-ms?ms=${ms}`)).ok(), 'steal window set').toBe(true);
      },
      endStealWindow: async () => {
        expect((await page.request.post('/__e2e/steal/end')).ok(), 'steal window ended').toBe(true);
      },
      endClock: async () => {
        expect((await page.request.post('/__e2e/clock/end')).ok(), 'turn clock ended').toBe(true);
      },
      releaseTracks: async () => {
        expect((await page.request.post('/__e2e/tracks/release')).ok(), 'card data released').toBe(true);
      },
    });

    await Promise.all(contexts.map((context) => context.close()));
    await page.request.delete(`/__e2e/tenants/${id}`);
    expect(problems, 'no page errors, no unexpected console errors and no 5xx').toEqual([]);
  },
});

/**
 * Presses "Start gry" and skips the intro that plays first; the start request goes out when the intro closes. Returns
 * when the game screen shows, so the game and its first clock exist on the server.
 */
export const startGame = async (host: Page): Promise<void> => {
  await host.getByTestId('start-game').click();
  await host.getByTestId('intro-skip').click();
  await expect(host.getByTestId('host-game')).toBeVisible();
};

export const meBar = (phone: Page): Locator => phone.getByTestId('me-bar');

export const expectTokens = async (phone: Page, tokens: number): Promise<void> =>
  expect(meBar(phone)).toHaveAccessibleName(new RegExp(` ${tokens} z 5 żetonów`));

export const myTimelineYears = async (phone: Page): Promise<number[]> => {
  await meBar(phone).click();
  const sheet = phone.getByTestId('my-timeline-sheet');
  const years = await sheet.locator('[data-testid="phone-card"] > span:first-child').allTextContents();
  await sheet.getByTestId('my-timeline-close').click();
  await expect(sheet).toBeHidden();

  return years.map(Number);
};

/**
 * Checks that a glowing avatar ring is drawn whole in Safari: no `filter` on the picture or above it (WebKit then
 * paints the square picture over the rounded ring, only its corners show), and the glow is a shadow of the ring.
 */
export const expectWholeRing = async (avatar: Locator): Promise<void> => {
  await expect(avatar).toBeVisible();
  const filters = await avatar.evaluate((img) => {
    const found: string[] = [];

    for (let el: Element | null = img; el; el = el.parentElement) {
      found.push(getComputedStyle(el).filter);
    }

    return found;
  });
  expect(filters.every((filter) => filter === 'none')).toBe(true);
  // The glow is the only shadow with a blur (after the colour: x, y, then a blur above 0); the gap and the ring are sharp
  await expect(avatar).toHaveCSS('box-shadow', /\) -?\d+px -?\d+px [1-9]\d*px/);
};

export { expect };

export const titleAsk = (phone: Page): Locator => phone.locator('[data-screen="ask"]');

export const titleStep = (phone: Page): Locator => phone.locator('[data-screen="say"], [data-screen="type"]');

export const knowTitle = async (phone: Page): Promise<void> => {
  await expect(titleAsk(phone)).toContainText('Znasz tytuł i wykonawcę?');
  await titleAsk(phone).getByTestId('ask-yes').click();
  await expect(titleStep(phone)).toBeVisible();
};
