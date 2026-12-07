// Shared steps of the party specs: three phones and a host in one game with a fixed seed, a record of everything each
// screen receives, and the check that no screen has the song of a running turn.
import type { Page } from '@playwright/test';
import { expect as baseExpect, type Party } from './support';
import { joinAs } from './table';

/** A busy machine (WebKit next to other jobs) needs longer than the 5 s of a normal check; the party specs use this `expect`. */
export const expect = baseExpect.configure({ timeout: 15_000 });

/**
 * Time of a whole party spec. `test.slow()` gives 90 s on desktop and 180 s on iOS; a spec with four WebKit contexts
 * on a busy runner (a click can take 5 s) needs more.
 */
export const PARTY_TIMEOUT_MS = 300_000;

/** The seed of every party spec: with it the deck, the turn order and the start cards are the same in each run. */
export const PARTY_SEED = 1;
/** The target of the party games (the smallest the host can set). */
export const TARGET = 5;
/** A steal window long enough for the clicks of a phone in WebKit on a busy machine (a click takes 1-5 s). */
export const STEAL_WINDOW_MS = 40_000;
/** Wait for a reveal that comes at the end of the steal window. */
export const WINDOW_END = { timeout: STEAL_WINDOW_MS + 10_000 };
/** A phone that lost Wi-Fi opens its stream again after the browser's own retry. */
export const RECONNECT = { timeout: 15_000 };

export type Card = { title: string; artist: string; year: number; trackId: string };
type TurnInfo = Card & { cover: string; order: string[]; timelines: Card[] };

/**
 * The song of the current turn, the turn order and the cards every phone shows, from the e2e server.
 * @param page - Any page of the test: it has the tenant cookie.
 */
export const turnInfo = async (page: Page): Promise<TurnInfo> =>
  (await (await page.request.get('/__e2e/turn-card')).json()) as TurnInfo;

/**
 * Keeps every live `view` and every JSON answer a page gets. The list lives in the test, so a reload of the page
 * does not clear it. Call before the page opens its address (an open page needs a reload after it).
 * @param page - Host or phone.
 * @returns the list it fills.
 */
const record = async (page: Page): Promise<string[]> => {
  const received: string[] = [];
  await page.exposeFunction('__recordView', (data: string) => void received.push(data));
  await page.addInitScript(() => {
    const Original = window.EventSource;
    const sink = (window as unknown as { __recordView: (data: string) => void }).__recordView;
    window.EventSource = class extends Original {
      constructor(url: string | URL, init?: EventSourceInit) {
        super(url, init);
        this.addEventListener('view', (event) => sink((event as MessageEvent<string>).data));
      }
    };
  });
  page.on('response', (res) => {
    if (!res.url().includes('/api/') || !res.headers()['content-type']?.includes('json')) return;
    void res.text().then(
      (text) => received.push(text),
      () => undefined,
    );
  });
  return received;
};

/**
 * Fails when a page has received the song of a turn that is not revealed yet. The artist and the year are only
 * checked when no shown card has them: a start card or an earlier reveal may show the same artist or year.
 * @param card - The song.
 * @param cover - Its cover URL.
 * @param shown - Cards that every screen may show.
 * @param received - What each page has received, by name.
 */
export const expectHidden = (
  card: Card,
  cover: string,
  shown: readonly Card[],
  received: Record<string, string[]>,
): void => {
  const secrets = [card.title, card.trackId, cover];
  if (!shown.some(({ artist }) => artist === card.artist)) secrets.push(card.artist);
  if (!shown.some(({ year }) => year === card.year)) secrets.push(`"year":${card.year}`);
  Object.entries(received).forEach(([who, list]) => {
    const text = list.join('\n');
    secrets.forEach((secret) => {
      // A boolean, so a failure does not print everything the page received
      const found = text.includes(secret) || text.includes(JSON.stringify(secret).slice(1, -1));
      expect(found, `${who} got "${secret}" before the reveal`).toBe(false);
    });
  });
};

/**
 * The gaps of the active phone's timeline that are right and wrong for a year (a card of the same year fits on
 * either side).
 * @param phone - The active phone, with the gap picker open.
 * @param year - Year of the song.
 */
export const gapsFor = async (phone: Page, year: number): Promise<{ right: number[]; wrong: number[] }> => {
  await expect(phone.getByTestId('gap-picker')).toBeVisible();
  const years = (
    await phone.locator('[data-testid="gap-picker"] [data-testid="phone-card"] > span:first-child').allTextContents()
  ).map(Number);
  const right: number[] = [];
  const wrong: number[] = [];
  for (let gap = 0; gap <= years.length; gap += 1) {
    const fits = (gap === 0 || years[gap - 1] <= year) && (gap === years.length || year <= years[gap]);
    (fits ? right : wrong).push(gap);
  }
  return { right, wrong };
};

/**
 * Picks a gap and types an answer on the active phone.
 * @param phone - The active phone.
 * @param gap - Gap to pick.
 * @param answer - Title and artist to type; none leaves the fields empty.
 */
export const prepare = async (phone: Page, gap: number, answer?: Pick<Card, 'title' | 'artist'>): Promise<void> => {
  await phone.getByTestId(`gap-${gap}`).click();
  if (!answer) return;
  await phone.getByTestId('answer-title').fill(answer.title);
  await phone.getByTestId('answer-artist').fill(answer.artist);
};

/**
 * The two taps of the lock-in ("Zatwierdź", then "Tak, zatwierdzam"). The question goes back after 10 s, and a click
 * in WebKit on a busy machine can take that long, so the second tap is sent at once (no wait for the button to
 * settle), and the whole step starts again when the question went back.
 * @param phone - The active phone.
 */
export const lockIn = async (phone: Page): Promise<void> => {
  const button = phone.getByTestId('lock-in');
  await expect(async () => {
    // Not a second tap when the question is already there: that tap would lock in
    if ((await button.textContent({ timeout: 5_000 })) !== 'Tak, zatwierdzam') await button.click({ timeout: 20_000 });
    await expect(button).toHaveText('Tak, zatwierdzam', { timeout: 2_000 });
    await button.dispatchEvent('click');
    await expect(button).toBeHidden({ timeout: 5_000 });
  }).toPass();
};

/**
 * A phone loses Wi-Fi: the browser goes offline and the server cuts its stream (and the others, which come back by
 * themselves).
 * @param party - Fixture.
 * @param phone - The phone.
 */
export const loseWifi = async (party: Party, phone: Page): Promise<void> => {
  await phone.context().setOffline(true);
  await party.dropStreams();
};

/**
 * The lobby, as the guests see it: the phones open the address under the QR code and type a name, the host connects
 * Spotify, picks the speaker and the decks, sets the target and starts the game.
 * @param party - Fixture.
 * @param page - The first phone (Kasia).
 * @returns the screens, what each one received, the turn order and helpers for the turns.
 */
export const openParty = async (party: Party, page: Page) => {
  const received: Record<string, string[]> = {};
  const host = await party.openHost();
  received.host = await record(host);
  await host.reload();
  const phones: Record<string, Page> = { Kasia: page, Ola: await party.openPhone(), Tomek: await party.openPhone() };
  for (const [name, phone] of Object.entries(phones)) received[name] = await record(phone);
  await phones.Ola.reload();
  await phones.Tomek.reload();

  const joinUrl = (await host.getByTestId('join-url').textContent()) ?? '';
  await expect(host.getByTestId('join-qr')).toBeVisible();
  for (const [name, phone] of Object.entries(phones)) {
    await phone.goto(joinUrl);
    await joinAs(phone, name);
  }
  await expect(host.getByTestId('player-count')).toContainText('3 gracze');
  await host.getByTestId('spotify-connect').click();
  await expect(host.getByTestId('spotify-state')).toHaveText('Spotify połączone');
  const picked = host.waitForResponse((res) => res.url().endsWith('/api/host/music/speaker'));
  await host.getByTestId('speaker').selectOption({ label: 'Sonos Salon' });
  await picked;
  await host.getByTestId('deck-aaae0002').locator('input').click();
  await host.getByTestId('deck-aaae0004').locator('input').click();
  await expect(host.getByTestId('decks-summary')).toHaveText('13 kart w talii · 4 pominięte');
  const saved = host.waitForResponse((res) => res.url().endsWith('/api/host/game/target'));
  await host.getByTestId('target').fill(String(TARGET));
  await saved;
  await host.getByTestId('start-game').click();
  await expect(host.getByTestId('host-game')).toBeVisible();

  const start = await turnInfo(page);
  // Every start card is on a screen from the first view on
  const shown: Card[] = [...start.timelines];
  return {
    host,
    phones,
    received,
    shown,
    /** Names in the order of play. */
    order: start.order,
    /** Checks that no page has the song of the running turn. */
    checkHidden: async (): Promise<void> => {
      // A traded card is on a timeline at once, so it is shown too
      const info = await turnInfo(page);
      expectHidden(info, info.cover, [...shown, ...info.timelines], received);
    },
    /** Waits for the turn of a player and gives their phone. */
    waitFor: async (name: string): Promise<Page> => {
      await expect(phones[name].getByTestId('my-turn')).toBeVisible();
      await expect(host.getByTestId('active-player')).toHaveText(name);
      return phones[name];
    },
    /** Presses "Następny" after a reveal and remembers the song as shown. */
    next: async (card: Card): Promise<void> => {
      shown.push(card);
      await host.getByTestId('next-turn').click();
      await expect(host.getByTestId('reveal')).toBeHidden();
    },
    /** The host ends the turn of the player who is on ("Zakończ turę") and presses "Następny". */
    skipTurn: async (card: Card): Promise<void> => {
      await host.getByTestId('end-turn').click();
      await host.getByTestId('confirm-yes').click();
      await expect(host.getByTestId('reveal')).toHaveAttribute('data-outcome', 'ended');
      shown.push(card);
      await host.getByTestId('next-turn').click();
      await expect(host.getByTestId('reveal')).toBeHidden();
    },
  };
};
