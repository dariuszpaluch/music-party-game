import type { Page } from '@playwright/test';
import { expect, test, type Party } from './support';

/** Track ids of the fixture editions aaae0001 + aaae0002: no view may ever hold one. */
const FIXTURE_TRACK_IDS = [
  'AAAAAAAAAAAAAAAAAAAAA1',
  'AAAAAAAAAAAAAAAAAAAAA2',
  'AAAAAAAAAAAAAAAAAAAAA3',
  'BBBBBBBBBBBBBBBBBBBBB1',
];

/** Records every `view` event the page gets on its live stream into `window.__views`. */
const RECORD_VIEWS = (): void => {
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
const receivedBy = async (page: Page, answers: string[]): Promise<string> =>
  [...(await page.evaluate(() => (window as unknown as { __views: string[] }).__views)), ...answers].join('\n');

/**
 * Collects the text of every JSON answer of `/api/` the page gets.
 * @param page - Host or phone.
 * @returns the list it fills.
 */
const collectAnswers = (page: Page): string[] => {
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
const joinAs = async (phone: Page, name: string): Promise<void> => {
  await phone.getByTestId('name-input').fill(name);
  await phone.getByTestId('join-button').click();
  await expect(phone.getByTestId('my-name')).toHaveText(name);
};

/**
 * Two phones join, the host connects Spotify, picks Sonos Salon and the editions aaae0001 + aaae0002 (4 cards).
 * @param party - Fixture.
 * @param page - The first phone.
 * @returns the host and the phones by name.
 */
const setUpTable = async (party: Party, page: Page) => {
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
  return { host, phones: { Kasia: page, Ola: ola } as Record<string, Page> };
};

/**
 * The phone of the player whose turn it is, read from the TV.
 * @param host - Host page.
 * @param phones - Phones by name.
 */
const activePhones = async (host: Page, phones: Record<string, Page>) => {
  const name = (await host.getByTestId('active-player').textContent()) ?? '';
  const otherName = Object.keys(phones).find((other) => other !== name) ?? '';
  return { name, active: phones[name], otherName, other: phones[otherName] };
};

test('the host starts, the active phone locks in, the TV reveals, and "Next" gives the other phone the turn', async ({
  page,
  party,
}) => {
  const { host, phones } = await setUpTable(party, page);
  const answers = { host: collectAnswers(host), Kasia: collectAnswers(phones.Kasia), Ola: collectAnswers(phones.Ola) };

  await host.getByTestId('start-game').click();

  await expect(host.getByTestId('host-game')).toBeVisible();
  await expect(host.getByTestId('round')).toHaveText('Runda 1');
  await expect(host.getByTestId('tv-card-count')).toHaveText(['1', '1']);
  await expect(host.getByTestId('turn-state')).toHaveText('Wybiera lukę na telefonie…');
  await expect(host.getByTestId('mystery-card')).toBeVisible();
  await expect(host.getByTestId('next-turn')).toBeDisabled();
  const { name, active, otherName, other } = await activePhones(host, phones);
  await expect(active.getByTestId('my-turn')).toContainText('Twoja tura');
  await expect(other.getByTestId('their-turn')).toContainText(`Teraz gra: ${name}`);
  await expect(other.getByTestId('my-timeline').getByTestId('phone-card')).toHaveCount(1);

  // The phone at 320 px: no sideways page scroll
  await active.setViewportSize({ width: 320, height: 700 });
  expect(await active.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  await expect(active.getByTestId('lock-in')).toBeDisabled();
  await active.getByTestId('gap-0').click();
  await expect(active.getByTestId('gap-0')).toHaveAttribute('aria-checked', 'true');
  await active.getByTestId('lock-in').click();
  await expect(active.getByTestId('lock-in')).toHaveText('Tak, zatwierdzam');

  // Before the reveal: nothing of the song anywhere
  const beforeReveal = {
    host: await receivedBy(host, answers.host),
    Kasia: await receivedBy(phones.Kasia, answers.Kasia),
    Ola: await receivedBy(phones.Ola, answers.Ola),
  };
  await active.getByTestId('lock-in').click();

  await expect(host.getByTestId('reveal')).toBeVisible();
  const title = (await host.getByTestId('reveal-title').textContent()) ?? '';
  const artist = (await host.getByTestId('reveal-artist').textContent()) ?? '';
  const year = (await host.getByTestId('reveal-year').textContent()) ?? '';
  expect(year).toMatch(/^\d{4}$/);
  for (const received of Object.values(beforeReveal)) {
    expect(received).toContain('"phase":"playing"');
    [title, artist, `"year":${year}`, ...FIXTURE_TRACK_IDS].forEach((secret) => expect(received).not.toContain(secret));
  }
  const outcome = await host.getByTestId('reveal').getAttribute('data-outcome');
  await expect(host.getByTestId('reveal-outcome')).toHaveText(outcome === 'right' ? 'dobra luka' : 'zła luka');
  await expect(active.getByTestId('phone-result')).toHaveAttribute('data-outcome', outcome ?? '');
  await expect(other.getByTestId('phone-result')).toContainText(name);
  await expect(host.getByTestId('next-turn')).toHaveText(`Następny: ${otherName}`);

  await host.getByTestId('next-turn').click();

  await expect(host.getByTestId('active-player')).toHaveText(otherName);
  await expect(other.getByTestId('my-turn')).toBeVisible();
  await expect(active.getByTestId('their-turn')).toContainText(`Teraz gra: ${otherName}`);
  await expect(host.getByTestId('tv-card-count')).toHaveText(
    name === 'Kasia' ? [outcome === 'right' ? '2' : '1', '1'] : ['1', outcome === 'right' ? '2' : '1'],
  );
});

test('a reload of the host screen and of the phones in the middle of a turn keeps the turn', async ({
  page,
  party,
}) => {
  const { host, phones } = await setUpTable(party, page);
  await host.getByTestId('start-game').click();
  const { name, active, other } = await activePhones(host, phones);
  await active.getByTestId('gap-1').click();

  await host.reload();
  await active.reload();
  await other.reload();

  await expect(host.getByTestId('active-player')).toHaveText(name);
  await expect(host.getByTestId('round')).toHaveText('Runda 1');
  await expect(other.getByTestId('their-turn')).toContainText(name);
  await expect(active.getByTestId('my-turn')).toBeVisible();
  await active.getByTestId('gap-1').click();
  await active.getByTestId('lock-in').click();
  await active.getByTestId('lock-in').click();
  await expect(host.getByTestId('reveal')).toBeVisible();

  await host.reload();
  await expect(host.getByTestId('reveal')).toBeVisible();
  await expect(host.getByTestId('next-turn')).toBeEnabled();
});

test('the host sees why the game cannot start', async ({ page, party }) => {
  const host = await party.openHost();
  await host.getByTestId('start-game').click();
  await expect(host.getByTestId('start-problem')).toHaveText('Nikt jeszcze nie dołączył. Poczekaj na graczy.');

  await page.goto('/');
  await joinAs(page, 'Kasia');
  await host.getByTestId('start-game').click();
  await expect(host.getByTestId('start-problem')).toHaveText('Najpierw połącz Spotify.');
  await host.getByTestId('spotify-connect').click();
  await host.getByTestId('start-game').click();
  await expect(host.getByTestId('start-problem')).toHaveText('Najpierw wybierz głośnik.');
});

test('a speaker problem keeps the turn waiting with a clear message and a retry', async ({ page, party }) => {
  const { host } = await setUpTable(party, page);
  const picked = host.waitForResponse((res) => res.url().endsWith('/api/host/music/speaker'));
  await host.getByTestId('speaker').selectOption({ label: 'Sonos Łazienka' });
  await picked;

  await host.getByTestId('start-game').click();

  await expect(host.getByTestId('game-music-problem')).toContainText('Nie widzę tego głośnika');
  await host.getByTestId('retry-music').click();
  await expect(host.getByTestId('game-music-problem')).toContainText('Nie widzę tego głośnika');
});

test('a phone that tries to join during the game is told the game has started', async ({ page, party }) => {
  const { host } = await setUpTable(party, page);
  await host.getByTestId('start-game').click();
  await expect(host.getByTestId('host-game')).toBeVisible();

  const late = await party.openPhone();
  await late.getByTestId('name-input').fill('Tomek');
  await late.getByTestId('join-button').click();

  await expect(late.getByTestId('join-error')).toHaveText('Gra już trwa - poproś gospodarza o dołączenie po kolejce.');
  await expect(host.getByTestId('tv-card-count')).toHaveText(['1', '1']);
});
