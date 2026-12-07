// The simulated party: a host screen and three phones play one whole game, from the join link to "Zagraj jeszcze raz".
// The deck and the turn order are fixed by a seed, so the script knows who plays when. The real-device party (Sonos,
// Spotify, real phones) is the owner's check; this test proves the flow and that no screen gets the song early.
import type { Page } from '@playwright/test';
import { expect, test, type Party } from './support';
import { joinAs } from './table';

const SEED = 1;
const TARGET = 5;
// Long enough for a click on a phone in WebKit (1-2 s each): the stealer needs about three
const STEAL_WINDOW_MS = 15_000;
const WINDOW_END = { timeout: STEAL_WINDOW_MS + 10_000 };
// A phone that lost Wi-Fi opens its stream again after the browser's own retry
const RECONNECT = { timeout: 15_000 };

test.use({ seed: SEED, covers: true, stealMs: 0 });
test.beforeEach(() => test.slow());

type Card = { title: string; artist: string; year: number; trackId: string };
type TurnInfo = Card & { cover: string; order: string[]; timelines: Card[] };

/**
 * The song of the current turn, the turn order and the cards every phone shows, from the e2e server.
 * @param page - Any page of the test: it has the tenant cookie.
 */
const turnInfo = async (page: Page): Promise<TurnInfo> =>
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
const expectHidden = (card: Card, cover: string, shown: readonly Card[], received: Record<string, string[]>): void => {
  const secrets = [card.title, card.trackId, cover];
  if (!shown.some(({ artist }) => artist === card.artist)) secrets.push(card.artist);
  if (!shown.some(({ year }) => year === card.year)) secrets.push(`"year":${card.year}`);
  Object.entries(received).forEach(([who, list]) => {
    const text = list.join('\n');
    secrets.forEach((secret) => {
      expect(text, `${who} got "${secret}" before the reveal`).not.toContain(secret);
      expect(text, `${who} got "${secret}" before the reveal`).not.toContain(JSON.stringify(secret).slice(1, -1));
    });
  });
};

/**
 * The gaps of the active phone's timeline that are right and wrong for a year (a card of the same year fits on
 * either side).
 * @param phone - The active phone, with the gap picker open.
 * @param year - Year of the song.
 */
const gapsFor = async (phone: Page, year: number): Promise<{ right: number[]; wrong: number[] }> => {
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
const prepare = async (phone: Page, gap: number, answer?: Pick<Card, 'title' | 'artist'>): Promise<void> => {
  await phone.getByTestId(`gap-${gap}`).click();
  if (!answer) return;
  await phone.getByTestId('answer-title').fill(answer.title);
  await phone.getByTestId('answer-artist').fill(answer.artist);
};

/**
 * The two taps of the lock-in ("Zatwierdź", then "Tak, zatwierdzam").
 * @param phone - The active phone.
 */
const lockIn = async (phone: Page): Promise<void> => {
  await phone.getByTestId('lock-in').click();
  await phone.getByTestId('lock-in').click();
};

/**
 * A phone loses Wi-Fi: the browser goes offline and the server cuts its stream (and the others, which come back by
 * themselves).
 * @param party - Fixture.
 * @param phone - The phone.
 */
const loseWifi = async (party: Party, phone: Page): Promise<void> => {
  await phone.context().setOffline(true);
  await party.dropStreams();
};

/**
 * Presses "Next" on the TV, and remembers the song of the turn as shown.
 * @param host - Host page.
 * @param card - Song of the turn that just ended.
 * @param shown - List of the shown cards.
 */
const next = async (host: Page, card: Card, shown: Card[]): Promise<void> => {
  shown.push(card);
  await host.getByTestId('next-turn').click();
  await expect(host.getByTestId('reveal')).toBeHidden();
};

test('a whole party: three phones play from the join link to "Zagraj jeszcze raz"', async ({ page, party }) => {
  const received: Record<string, string[]> = {};
  const host = await party.openHost();
  received.host = await record(host);
  await host.reload();
  const phones: Record<string, Page> = { Kasia: page, Ola: await party.openPhone(), Tomek: await party.openPhone() };
  for (const [name, phone] of Object.entries(phones)) received[name] = await record(phone);
  await phones.Ola.reload();
  await phones.Tomek.reload();

  // The lobby: phones open the address of the QR code, the host sets Spotify, the speaker, the decks and the target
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
  const [first, second, third] = start.order;
  // Every start card is on a screen from the first view on
  const shown: Card[] = [...start.timelines];
  /** Checks that no page has the song of the running turn. */
  const checkHidden = async (): Promise<void> => {
    const { cover, ...card } = await turnInfo(page);
    expectHidden(card, cover, shown, received);
  };
  const waitFor = async (name: string): Promise<Page> => {
    await expect(phones[name].getByTestId('my-turn')).toBeVisible();
    await expect(host.getByTestId('active-player')).toHaveText(name);
    return phones[name];
  };

  // Turn 1 - the first player: the host pauses and resumes, looks at the players; a phone loses Wi-Fi; the right
  // answer wins a token; the host takes the lock-in back and the player locks in again
  const p1 = await waitFor(first);
  const sleeper = phones[third];
  let card = await turnInfo(page);
  const gap1 = (await gapsFor(p1, card.year)).right[0];
  await prepare(p1, gap1, card);
  await host.getByTestId('pause-toggle').click();
  await expect(host.getByTestId('paused-banner')).toContainText('Pauza');
  await expect(sleeper.getByTestId('phone-paused')).toBeVisible();
  await host.getByTestId('pause-toggle').click();
  await expect(sleeper.getByTestId('phone-paused')).toBeHidden();
  await host.getByTestId('players-open').click();
  await expect(host.getByTestId('dialog-player')).toHaveCount(3);
  await host.getByTestId('players-close').click();

  await expect(sleeper.getByTestId('tokens-value')).toHaveText('2 / 5');
  const viewsBefore = received[third].length;
  await loseWifi(party, sleeper);
  await checkHidden();
  await lockIn(p1);
  await expect(host.getByTestId('reveal')).toHaveAttribute('data-outcome', 'right');
  await expect(p1.getByTestId('tokens-value')).toHaveText('3 / 5');
  await sleeper.context().setOffline(false);
  // The phone that was offline catches up: its seat, tokens and timeline are the same, and the result is there
  await expect(sleeper.getByTestId('phone-result')).toContainText(first, RECONNECT);
  await expect(sleeper.getByTestId('name-input')).toHaveCount(0);
  await expect(sleeper.getByTestId('phone-game')).toBeVisible();
  await expect(sleeper.getByTestId('tokens-value')).toHaveText('2 / 5');
  await expect(sleeper.getByTestId('my-timeline').getByTestId('phone-card')).toHaveCount(1);
  expect(received[third].length).toBeGreaterThan(viewsBefore);

  await host.getByTestId('undo').click();
  await expect(host.getByTestId('confirm-dialog')).toContainText(`Cofnąć: zablokowanie luki (${first})?`);
  await host.getByTestId('confirm-yes').click();
  await expect(p1.getByTestId('my-turn')).toBeVisible();
  await expect(p1.getByTestId('tokens-value')).toHaveText('2 / 5');
  await prepare(p1, gap1, card);
  await lockIn(p1);
  await expect(host.getByTestId('reveal')).toHaveAttribute('data-outcome', 'right');
  await expect(p1.getByTestId('tokens-value')).toHaveText('3 / 5');
  await expect(p1.getByTestId('my-timeline').getByTestId('phone-card')).toHaveCount(2);
  await next(host, card, shown);
  // The check bites: the song of turn 1 is on every screen now, so the same check must fail for it
  expect(() => expectHidden(card, `/__e2e/cover/${card.trackId}.jpg`, [], received)).toThrow();

  // Turn 2 - the second player: skip, a phone that loses Wi-Fi on its own turn and reloads, a wrong gap with a wrong
  // answer; the first player steals the right gap; the host accepts the answer
  await party.setStealMs(STEAL_WINDOW_MS);
  const p2 = await waitFor(second);
  const { cover: skippedCover, ...skipped } = await turnInfo(page);
  await p2.getByTestId('skip').click();
  await p2.getByTestId('spend-yes').click();
  await expect(p2.getByTestId('tokens-value')).toHaveText('1 / 5');
  await expect.poll(async () => (await turnInfo(page)).trackId).not.toBe(skipped.trackId);
  card = await turnInfo(page);
  const gaps2 = await gapsFor(p2, card.year);
  // The seed gives a song with a different year than the start card of this player
  expect(gaps2.right).toHaveLength(1);
  expect(gaps2.wrong).toHaveLength(1);
  await prepare(p2, gaps2.wrong[0], { title: 'Nie wiem', artist: 'Nikt' });
  await loseWifi(party, p2);
  await p2.context().setOffline(false);
  await p2.reload();
  await expect(p2.getByTestId('my-turn')).toBeVisible(RECONNECT);
  await expect(p2.getByTestId('tokens-value')).toHaveText('1 / 5');
  await expect(p2.getByTestId(`gap-${gaps2.wrong[0]}`)).toHaveAttribute('aria-checked', 'true');
  await expect(p2.getByTestId('answer-title')).toHaveValue('Nie wiem');
  await expect(host.getByTestId('active-player')).toHaveText(second);
  await checkHidden();
  expectHidden(skipped, skippedCover, shown, received);
  await lockIn(p2);

  const thief = phones[first];
  await expect(host.getByTestId('steal-countdown')).toBeVisible();
  await thief.getByTestId('steal-button').click();
  await thief.getByTestId(`steal-gap-${gaps2.right[0]}`).click();
  await thief.getByTestId('steal-yes').click();
  await expect(thief.getByTestId('steal-done')).toBeVisible();
  await expect(thief.getByTestId('tokens-value')).toHaveText('2 / 5');
  await checkHidden();
  await expect(host.getByTestId('reveal')).toBeVisible(WINDOW_END);
  await expect(host.getByTestId('reveal-steal-title')).toHaveText(`${first} kradnie!`);
  await expect(thief.getByTestId('phone-steal-result')).toContainText('Kradzież udana!');
  await expect(thief.getByTestId('my-timeline').getByTestId('phone-card')).toHaveCount(3);
  await expect(host.getByTestId('judge-answer')).toHaveText('Uznaj');
  await host.getByTestId('judge-answer').click();
  await expect(p2.getByTestId('tokens-value')).toHaveText('2 / 5');
  await next(host, card, shown);

  // Turn 3 - the third player: the host screen is reloaded in the middle of the turn; a right gap; a steal with the
  // wrong gap costs a token and wins nothing
  const p3 = await waitFor(third);
  card = await turnInfo(page);
  const gaps3 = await gapsFor(p3, card.year);
  await prepare(p3, gaps3.right[0]);
  await host.reload();
  await expect(host.getByTestId('active-player')).toHaveText(third);
  await expect(host.getByTestId('round')).toHaveText('Runda 1');
  await expect(host.getByTestId('mystery-card')).toBeVisible();
  await expect(host.getByTestId('tv-card-count')).toHaveCount(3);
  await checkHidden();
  await lockIn(p3);
  const fool = phones[second];
  await fool.getByTestId('steal-button').click();
  const other = gaps3.right[0] === 0 ? 1 : 0;
  await fool.getByTestId(`steal-gap-${other}`).click();
  await fool.getByTestId('steal-yes').click();
  await expect(fool.getByTestId('steal-done')).toBeVisible();
  await checkHidden();
  await expect(host.getByTestId('reveal')).toBeVisible(WINDOW_END);
  await expect(host.getByTestId('reveal-steal')).toHaveAttribute('data-stolen-by', 'none');
  await expect(fool.getByTestId('phone-steal-result')).toContainText('Kradzież nieudana');
  await expect(fool.getByTestId('tokens-value')).toHaveText('1 / 5');
  await next(host, card, shown);

  // Turn 4 - the first player again, no window: a right gap and a right answer. Two rounds later this player has 4 cards
  await party.setStealMs(0);
  const again = await waitFor(first);
  card = await turnInfo(page);
  await prepare(again, (await gapsFor(again, card.year)).right[0], card);
  await checkHidden();
  await lockIn(again);
  await expect(host.getByTestId('reveal-token-won')).toBeVisible();
  await expect(again.getByTestId('tokens-value')).toHaveText('3 / 5');
  await expect(again.getByTestId('cards-value')).toContainText('4 / 5');
  await next(host, card, shown);

  // Turn 5 - the second player plays; the first one trades 3 tokens for the 5th card (the last round starts)
  const p5 = await waitFor(second);
  card = await turnInfo(page);
  await again.getByTestId('trade').click();
  await again.getByTestId('spend-yes').click();
  await expect(again.getByTestId('cards-value')).toContainText('5 / 5');
  await expect(again.getByTestId('tokens-value')).toHaveText('0 / 5');
  await expect(host.getByTestId('trade-notice')).toContainText(`${first} wymienia 3 żetony na kartę: `);
  await expect(host.getByTestId('last-round')).toHaveText('Ostatnia runda');
  await prepare(p5, (await gapsFor(p5, card.year)).right[0]);
  await checkHidden();
  await lockIn(p5);
  await expect(host.getByTestId('reveal')).toBeVisible();
  await next(host, card, shown);

  // Turn 6 - the third player is slow: the host ends the turn, "Next" shows the results
  await waitFor(third);
  card = await turnInfo(page);
  await checkHidden();
  await host.getByTestId('end-turn').click();
  await expect(host.getByTestId('confirm-dialog')).toContainText(`Zakończyć turę ${third}? Karta odpada.`);
  await host.getByTestId('confirm-yes').click();
  await expect(host.getByTestId('reveal')).toHaveAttribute('data-outcome', 'ended');
  await expect(host.getByTestId('next-turn')).toContainText('Pokaż wyniki');
  await host.getByTestId('next-turn').click();

  // The end: the first player has 5 cards and wins; every phone shows the end screen
  await expect(host.getByTestId('host-end')).toBeVisible();
  await expect(host.getByTestId('end-winner')).toContainText(first);
  await expect(host.getByTestId('end-row')).toHaveCount(3);
  await expect(phones[first].getByTestId('phone-end-place')).toHaveText('1. miejsce');
  for (const phone of Object.values(phones)) await expect(phone.getByTestId('phone-end')).toBeVisible();
  // The skipped song was never played for anyone: it is on no screen even now
  const everything = Object.values(received).flat().join('\n');
  expect(everything).not.toContain(skipped.trackId);
  expect(everything).not.toContain(JSON.stringify(skipped.title).slice(1, -1));

  // Play again: the lobby with the same players, then a new game starts
  await host.getByTestId('play-again').click();
  await host.getByTestId('confirm-yes').click();
  await expect(host.getByTestId('player-count')).toContainText('3 gracze');
  await expect(host.getByTestId('target-value')).toHaveText(String(TARGET));
  for (const phone of Object.values(phones)) await expect(phone.getByTestId('phone-lobby')).toBeVisible();
  await host.getByTestId('start-game').click();
  await expect(host.getByTestId('host-game')).toBeVisible();
  await expect(phones[first].getByTestId('cards-value')).toContainText(`1 / ${TARGET}`);
});
