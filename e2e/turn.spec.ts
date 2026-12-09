import type { Page } from '@playwright/test';

import { lockIn } from './partyTable';
import { expect, test } from './support';
import { activePhones, collectAnswers, FIXTURE_TRACK_IDS, joinAs, receivedBy, setUpTable } from './table';

/**
 * The lock-in for the `@ios` turn test. A click in WebKit on a busy machine can be slow, so the step is tried again
 * until the turn moves on.
 * @param phone - The active phone.
 */
const lockInOnSafari = async (phone: Page): Promise<void> => {
  const button = phone.getByTestId('lock-in');
  const yes = phone.getByTestId('lock-in-yes');
  await expect(async () => {
    // The question may be open from the try before: a tap on "Zatwierdź" behind it would not reach the button
    if (!(await yes.isVisible())) await button.click({ timeout: 20_000 });
    await yes.dispatchEvent('click');
    await expect(button).toBeHidden({ timeout: 5_000 });
  }).toPass();
};

test(
  'the host starts, the active phone locks in, the TV reveals, and "Next" gives the other phone the turn',
  { tag: ['@phone-only', '@ios'] },
  async ({ page, party }) => {
    const { host, phones } = await setUpTable(party, page);
    const answers = {
      host: collectAnswers(host),
      Kasia: collectAnswers(phones.Kasia),
      Ola: collectAnswers(phones.Ola),
    };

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

    // Before the reveal: nothing of the song anywhere. Taken before the lock-in: the question lasts only 10 s and WebKit
    // on a busy runner needs longer for these reads
    const beforeReveal = {
      host: await receivedBy(host, answers.host),
      Kasia: await receivedBy(phones.Kasia, answers.Kasia),
      Ola: await receivedBy(phones.Ola, answers.Ola),
    };
    await lockInOnSafari(active);

    await expect(host.getByTestId('reveal')).toBeVisible();
    const title = (await host.getByTestId('reveal-title').textContent()) ?? '';
    const artist = (await host.getByTestId('reveal-artist').textContent()) ?? '';
    const year = (await host.getByTestId('reveal-year').textContent()) ?? '';
    expect(year).toMatch(/^\d{4}$/);
    for (const received of Object.values(beforeReveal)) {
      expect(received).toContain('"phase":"playing"');
      [title, artist, `"year":${year}`, ...FIXTURE_TRACK_IDS].forEach((secret) =>
        expect(received).not.toContain(secret),
      );
    }
    const outcome = await host.getByTestId('reveal').getAttribute('data-outcome');
    await expect(host.getByTestId('reveal-outcome')).toHaveText(outcome === 'right' ? 'dobra luka' : 'zła luka');
    await expect(active.getByTestId('phone-result')).toHaveAttribute('data-outcome', outcome ?? '');
    await expect(other.getByTestId('phone-result')).toContainText(name);
    // The song shows once on each phone: on the active timeline when the gap was right, else as its own row
    const songRows = (phone: typeof active) => phone.getByTestId('phone-card').filter({ hasText: title });
    await expect(songRows(active)).toHaveCount(1);
    await expect(songRows(other)).toHaveCount(1);
    if (outcome === 'right') await expect(active.getByTestId('my-timeline').getByText(title)).toBeVisible();
    await expect(host.getByTestId('next-turn')).toHaveText(`Następny: ${otherName}`);

    await host.getByTestId('next-turn').click();

    await expect(host.getByTestId('active-player')).toHaveText(otherName);
    await expect(other.getByTestId('my-turn')).toBeVisible();
    await expect(active.getByTestId('their-turn')).toContainText(`Teraz gra: ${otherName}`);
    await expect(host.getByTestId('tv-card-count')).toHaveText(
      name === 'Kasia' ? [outcome === 'right' ? '2' : '1', '1'] : ['1', outcome === 'right' ? '2' : '1'],
    );
  },
);

test(
  'a reload of the host screen and of the phones in the middle of a turn keeps the turn',
  { tag: '@phone-only' },
  async ({ page, party }) => {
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
    await active.getByTestId('lock-in-yes').click();
    await expect(host.getByTestId('reveal')).toBeVisible();

    await host.reload();
    await expect(host.getByTestId('reveal')).toBeVisible();
    await expect(host.getByTestId('next-turn')).toBeEnabled();
  },
);

test('the host sees why the game cannot start', { tag: '@phone-only' }, async ({ page, party }) => {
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

test(
  'a speaker problem keeps the turn waiting with a clear message and a retry',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { host } = await setUpTable(party, page);
    const picked = host.waitForResponse((res) => res.url().endsWith('/api/host/music/speaker'));
    await host.getByTestId('speaker').selectOption({ label: 'Sonos Łazienka' });
    await picked;

    await host.getByTestId('start-game').click();

    await expect(host.getByTestId('game-music-problem')).toContainText('Nie widzę tego głośnika');
    await host.getByTestId('retry-music').click();
    await expect(host.getByTestId('game-music-problem')).toContainText('Nie widzę tego głośnika');
  },
);

test('"Wróć" in the lock-in question keeps the turn open', { tag: '@phone-only' }, async ({ page, party }) => {
  const { host, phones } = await setUpTable(party, page);
  await host.getByTestId('start-game').click();
  const { active } = await activePhones(host, phones);
  await active.getByTestId('gap-0').click();

  await active.getByTestId('lock-in').click();
  await expect(active.getByTestId('lock-in-ask')).toContainText('Zatwierdzić?');
  await expect(active.getByTestId('lock-in-ask-answer')).toHaveText('Bez tytułu i wykonawcy');
  await active.getByTestId('lock-in-back').click();

  await expect(active.getByTestId('lock-in-ask')).toBeHidden();
  await expect(active.getByTestId('lock-in')).toBeEnabled();
  await expect(host.getByTestId('reveal')).toBeHidden();
});

test(
  'the TV shows the gap the active phone points at, before the lock-in',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { host, phones } = await setUpTable(party, page);
    await host.getByTestId('start-game').click();
    const { active } = await activePhones(host, phones);
    const timeline = host.getByTestId('tv-timeline');
    await expect(timeline.getByTestId('mystery-card')).toHaveCount(0);

    await active.getByTestId('gap-1').click();
    await expect(timeline.getByTestId('mystery-card')).toHaveAttribute('data-pointed', 'true');
    await expect(host.getByTestId('turn-state')).toContainText('Wybiera lukę: po ');
    // The "?" card stands after the one card of the timeline
    await expect(
      timeline.getByTestId('tv-card').locator('xpath=following::*[@data-testid="mystery-card"]'),
    ).toHaveCount(1);

    await active.getByTestId('gap-0').click();
    await expect(
      timeline.getByTestId('tv-card').locator('xpath=preceding::*[@data-testid="mystery-card"]'),
    ).toHaveCount(1);

    await lockIn(active);
    await expect(host.getByTestId('reveal')).toBeVisible();
  },
);

test(
  'the "?" card slides only when it moves, not after a layout change',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { host, phones } = await setUpTable(party, page, true);
    await host.getByTestId('start-game').click();
    const { active } = await activePhones(host, phones);
    // Counts the slides of the "?" card (useFlip animates with element.animate)
    await host.evaluate(() => {
      const flips = { count: 0 };
      Object.assign(window, { flips });
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (this: Element, ...args: Parameters<Element['animate']>) {
        if ((this as HTMLElement).dataset.flip === 'mystery') flips.count += 1;
        return animate.apply(this, args);
      };
    });
    const slides = () => host.evaluate(() => (window as unknown as { flips: { count: number } }).flips.count);

    // A narrower window moves the card without a render; the next render must not slide it in from the old place
    await host.setViewportSize({ width: 1300, height: 810 });
    // The resize observer reports at the next frame
    await host.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    expect((await host.request.post('/api/host/players', { data: { name: 'Zosia' } })).status()).toBe(204);
    await expect(host.getByTestId('tv-player')).toHaveCount(3);
    expect(await slides()).toBe(0);

    await active.getByTestId('gap-0').click();
    await expect(host.getByTestId('tv-timeline').getByTestId('mystery-card')).toBeVisible();
    await expect.poll(slides).toBe(1);
  },
);
