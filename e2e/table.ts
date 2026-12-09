// Shared steps of the game specs: a table of two phones and a host, and what a page has received.
import type { Page } from '@playwright/test';

import { expect, type Party } from './support';

/** Track ids of the fixture editions aaae0001 + aaae0002: no view may ever hold one. */
export const FIXTURE_TRACK_IDS = [
  'AAAAAAAAAAAAAAAAAAAAA1',
  'AAAAAAAAAAAAAAAAAAAAA2',
  'AAAAAAAAAAAAAAAAAAAAA3',
  'BBBBBBBBBBBBBBBBBBBBB1',
];

/** Records every `view` event the page gets on its live stream into `window.__views`. */
export const RECORD_VIEWS = (): void => {
  const recorded: string[] = [];
  Object.assign(window, { __views: recorded });
  const Original = window.EventSource;
  window.EventSource = class extends Original {
    constructor(url: string | URL, init?: EventSourceInit) {
      super(url, init);
      this.addEventListener('view', (event) => recorded.push((event as MessageEvent<string>).data));
    }
  };
};

/**
 * Everything a page has received so far: the live views and the JSON answers of the API.
 * @param page - Host or phone.
 * @param answers - JSON answers collected from `response` events.
 */
export const receivedBy = async (page: Page, answers: string[]): Promise<string> =>
  [...(await page.evaluate(() => (window as unknown as { __views: string[] }).__views)), ...answers].join('\n');

/**
 * Collects the text of every JSON answer of `/api/` the page gets.
 * @param page - Host or phone.
 * @returns the list it fills.
 */
export const collectAnswers = (page: Page): string[] => {
  const answers: string[] = [];
  page.on('response', (res) => {
    if (res.url().includes('/api/') && res.headers()['content-type']?.includes('json')) {
      void res.text().then(
        (text) => answers.push(text),
        () => undefined,
      );
    }
  });
  return answers;
};

/**
 * Types a name on a phone and joins.
 * @param phone - Phone page on `/`.
 * @param name - Player name.
 */
export const joinAs = async (phone: Page, name: string): Promise<void> => {
  await phone.getByTestId('name-input').fill(name);
  await phone.getByTestId('join-button').click();
  await expect(phone.getByTestId('my-name')).toHaveText(name);
};

/**
 * Two phones join, the host connects Spotify, picks Sonos Salon and the editions aaae0001 + aaae0002 (4 cards).
 * @param party - Fixture.
 * @param page - The first phone.
 * @param bigDeck - Also pick edition aaae0005 (8 more cards), for games that last more than one turn.
 * @returns the host and the phones by name.
 */
export const setUpTable = async (party: Party, page: Page, bigDeck = false) => {
  await page.addInitScript(RECORD_VIEWS);
  const host = await party.openHost();
  await host.addInitScript(RECORD_VIEWS);
  await host.reload();
  const ola = await party.openPhone();
  await ola.addInitScript(RECORD_VIEWS);
  await ola.reload();
  await page.goto('/');
  await joinAs(page, 'Kasia');
  await joinAs(ola, 'Ola');
  await host.getByTestId('spotify-connect').click();
  await expect(host.getByTestId('spotify-state')).toHaveText('Spotify połączone');
  const picked = host.waitForResponse((res) => res.url().endsWith('/api/host/music/speaker'));
  await host.getByTestId('speaker').selectOption({ label: 'Sonos Salon' });
  await picked;
  await host.getByTestId('deck-aaae0002').locator('input').click();
  await expect(host.getByTestId('decks-summary')).toHaveText('4 karty w talii · 4 pominięte');
  if (bigDeck) {
    await host.getByTestId('deck-aaae0004').locator('input').click();
    await expect(host.getByTestId('decks-summary')).toHaveText('13 kart w talii · 4 pominięte');
  }
  return { host, phones: { Kasia: page, Ola: ola } as Record<string, Page> };
};

/**
 * The phone of the player whose turn it is, read from the TV.
 * @param host - Host page.
 * @param phones - Phones by name.
 */
export const activePhones = async (host: Page, phones: Record<string, Page>) => {
  const name = (await host.getByTestId('active-player').textContent()) ?? '';
  const otherName = Object.keys(phones).find((other) => other !== name) ?? '';
  return { name, active: phones[name], otherName, other: phones[otherName] };
};

/**
 * The active phone locks in the first gap, the TV reveals, and the host presses "Next".
 * @param host - Host page.
 * @param phones - Phones by name (every player has one).
 * @returns the name of the player who played.
 */
export const playTurn = async (host: Page, phones: Record<string, Page>): Promise<string> => {
  const { name, active } = await activePhones(host, phones);
  await active.getByTestId('gap-0').click();
  await active.getByTestId('lock-in').click();
  await active.getByTestId('lock-in-yes').click();
  await expect(host.getByTestId('reveal')).toBeVisible();
  await host.getByTestId('next-turn').click();
  await expect(host.getByTestId('reveal')).toBeHidden();
  return name;
};

/**
 * Like `playTurn`, but the active phone picks a gap that is right for the song (read from the test server), so the card
 * stays on the timeline.
 * @param host - Host page.
 * @param phones - Phones by name (every player has one).
 * @param pressNext - Press "Next" at the end (default). Without it the screen stays on the reveal.
 * @returns the name of the player who played.
 */
export const playRightTurn = async (host: Page, phones: Record<string, Page>, pressNext = true): Promise<string> => {
  const { name, active } = await activePhones(host, phones);
  const { year } = (await (await host.request.get('/__e2e/turn-card')).json()) as { year: number };
  await expect(active.getByTestId('gap-picker')).toBeVisible();
  const years = await active
    .locator('[data-testid="gap-picker"] [data-testid="phone-card"] > span:first-child')
    .allTextContents();
  // The first span of a card row is its year; a card with the same year fits on either side
  const gap = years.filter((other) => Number(other) <= year).length;
  await active.getByTestId(`gap-${gap}`).click();
  await active.getByTestId('lock-in').click();
  await active.getByTestId('lock-in-yes').click();
  await expect(host.getByTestId('reveal')).toBeVisible();
  await expect(host.getByTestId('reveal')).toHaveAttribute('data-outcome', 'right');
  if (!pressNext) return name;
  await host.getByTestId('next-turn').click();
  await expect(host.getByTestId('reveal')).toBeHidden();
  return name;
};
