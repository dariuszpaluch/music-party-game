import {
  test as base,
  expect,
  type APIRequestContext,
  type BrowserContext,
  type Locator,
  type Page,
} from '@playwright/test';

import type { JoinedPlayer } from '../src/shared/game';
import { TENANT_COOKIE } from './constants';

const HOST_VIEWPORT = { width: 1440, height: 810 };
const IGNORED_CONSOLE = [
  /status of 4\d\d/,
  /ERR_INCOMPLETE_CHUNKED_ENCODING|ERR_INTERNET_DISCONNECTED|Connection terminated unexpectedly/,
  /interactive-widget/,
  /Failed to load resource: WebKit encountered an internal error/,
];
const WEBKIT_CANCELLED_FETCH = /\/api\/((host|player)\/[\w-]+|avatars)(\?.*)? due to access control checks\.$/;

export type Party = {
  openHost: () => Promise<Page>;
  joinByApi: (name: string) => Promise<JoinedPlayer>;
  openPhone: () => Promise<Page>;
  dropStreams: () => Promise<void>;
  /** 0 = none. */
  setStealMs: (ms: number) => Promise<void>;
  endStealWindow: () => Promise<void>;
  /** Position pick: the card drops. Answer step: the position is locked with no answer. */
  endClock: () => Promise<void>;
  /** Lets the held card data requests of a link-only collection answer (`test.use({ collections: 'link-only' })`). */
  releaseSongs: () => Promise<void>;
};

/** The test ends the window with `party.endStealWindow()` after its clicks, so a slow phone never races the reveal. */
export const OPEN_STEAL_MS = 600_000;

const watch = (page: Page, problems: string[]): void => {
  page.on('pageerror', (error) => {
    if (WEBKIT_CANCELLED_FETCH.test(error.message)) {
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

const postJoin = async (request: APIRequestContext, name: string): Promise<JoinedPlayer> => {
  const res = await request.post('/api/join', { data: { name } });
  expect(res.ok(), `join ${name}`).toBe(true);

  return (await res.json()) as JoinedPlayer;
};

const skipRevealShow = (): void => {
  new MutationObserver(() => document.querySelector<HTMLElement>('[data-testid="reveal-skip"]')?.click()).observe(
    document,
    { childList: true, subtree: true },
  );
};

export const test = base.extend<{
  party: Party;
  /** The steal window in ms. 0 = none: a lock-in reveals at once. */
  stealMs: number;
  /** Fixes the deck order and the turn order, for a script that needs known cards. 0 = random. */
  seed: number;
  covers: boolean;
  /** The host screen plays the reveal show. Off by default, as on a TV with reduced motion. */
  motion: boolean;
  /** The host page does not press "Dalej" of the show at once: a spec looks at the still show. */
  stillShow: boolean;
  /** `link-only`: one collection with only Spotify links. Its card data waits for `releaseSongs`. */
  collections: 'fixtures' | 'link-only';
}>({
  stealMs: [0, { option: true }],
  seed: [0, { option: true }],
  covers: [false, { option: true }],
  motion: [false, { option: true }],
  stillShow: [false, { option: true }],
  collections: ['fixtures', { option: true }],
  party: async ({ page, browser, baseURL, stealMs, seed, covers, motion, stillShow, collections }, use, testInfo) => {
    const url = baseURL ?? '';
    const created = await page.request.post(
      `/__e2e/tenants?stealMs=${stealMs}&seed=${seed}&covers=${covers ? 1 : 0}&collections=${collections}`,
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
      releaseSongs: async () => {
        expect((await page.request.post('/__e2e/songs/release')).ok(), 'card data released').toBe(true);
      },
    });

    await Promise.all(contexts.map((context) => context.close()));
    await page.request.delete(`/__e2e/tenants/${id}`);
    expect(problems, 'no page errors, no unexpected console errors and no 5xx').toEqual([]);
  },
});

/** Returns when the game screen shows, so the game and its first clock exist on the server. */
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

/** WebKit paints the square picture over the rounded ring when a `filter` is on the picture or above it. */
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
  await expect(avatar).toHaveCSS('box-shadow', /\) -?\d+px -?\d+px [1-9]\d*px/);
};

export { expect };

export const askStep = (phone: Page): Locator => phone.locator('[data-screen="ask"]');

export const answerStep = (phone: Page): Locator => phone.locator('[data-screen="say"], [data-screen="type"]');

export const knowTitle = async (phone: Page): Promise<void> => {
  await expect(askStep(phone)).toContainText('Znasz tytuł i wykonawcę?');
  await askStep(phone).getByTestId('ask-yes').click();
  await expect(answerStep(phone)).toBeVisible();
};
