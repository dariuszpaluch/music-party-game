import type { Page } from '@playwright/test';

import { expect, expectWholeRing, knowTitle, meBar, startGame, test, titleAsk } from './support';
import { activePhones, collectAnswers, FIXTURE_TRACK_IDS, receivedBy, setUpTable } from './table';

/**
 * The lock-in for the `@ios` turn test. A click in WebKit on a busy machine can be slow, so the step is tried again
 * until the turn moves on.
 * @param phone - The active phone.
 */
const lockInOnSafari = async (phone: Page): Promise<void> => {
  const button = phone.getByTestId('lock-in');
  await expect(async () => {
    await button.dispatchEvent('click');
    await expect(button).toBeHidden({ timeout: 5_000 });
  }).toPass();
};

test(
  'the host starts, the active phone locks in, the TV reveals, and "Next" gives the other phone the turn',
  { tag: ['@phone-only', '@ios'] },
  async ({ page, party, browserName }) => {
    const { host, phones } = await setUpTable(party, page);
    const answers = {
      host: collectAnswers(host),
      Kasia: collectAnswers(phones.Kasia),
      Ola: collectAnswers(phones.Ola),
    };

    await startGame(host);

    await expect(host.getByTestId('host-game')).toBeVisible();
    await expect(host.getByTestId('round')).toHaveText('Runda 1');
    await expect(host.getByTestId('tv-card-count')).toHaveText(['1', '1']);
    // The phone picks: the gap step runs and no state line shows (it is for a turn without a phone)
    await expect(host.getByTestId('pick-countdown')).toContainText('Wybiera lukę');
    await expect(host.getByTestId('turn-state')).toHaveCount(0);
    await expect(host.getByTestId('mystery-card')).toBeVisible();
    await expect(host.getByTestId('next-turn')).toBeDisabled();
    const { name, active, otherName, other } = await activePhones(host, phones);
    await expect(active.getByTestId('my-turn')).toContainText('Gdzie pasuje piosenka?');
    await expect(other.getByTestId('their-turn')).toContainText(`Teraz gra ${name}`);
    await expect(other.getByTestId('their-turn')).toContainText('Wybiera miejsce dla piosenki.');
    // The game has no header: no language switch, no rules button
    await expect(other.getByRole('radio', { name: 'EN', exact: true })).toHaveCount(0);
    await expect(active.getByRole('radio', { name: 'EN', exact: true })).toHaveCount(0);
    await expect(other.getByTestId('rules-open')).toHaveCount(0);
    await expect(active.getByTestId('rules-open')).toHaveCount(0);
    // "Me" opens my timeline over the screen; Esc closes it and focus goes back to "me".
    // A tap on the X: no focus ring on "me". WebKit on Linux (CI) focuses a tapped button, and the dialog then draws
    // the ring itself; Safari on an iPhone and on a Mac does not, so there a ring would come from our code. A plain
    // button tells which engine this is: "me" itself would hide a `focus()` call in its own tap handler
    await other.evaluate(() => {
      const probe = document.createElement('button');
      probe.dataset.testid = 'focus-probe';
      probe.textContent = 'probe';
      // Over everything, so nothing else takes the tap
      probe.style.cssText = 'position: fixed; inset: 0 auto auto 0; z-index: 2147483647';
      document.body.append(probe);
    });
    await other.getByTestId('focus-probe').click();
    const tapFocuses = await other.getByTestId('focus-probe').evaluate((el) => {
      const focused = document.activeElement === el;
      el.remove();
      return focused;
    });
    await meBar(other).click();
    await expect(other.getByTestId('my-timeline-sheet').getByTestId('phone-card')).toHaveCount(1);
    await other.getByTestId('my-timeline-close').click();
    await expect(other.getByTestId('my-timeline-sheet')).toHaveCount(0);
    if (browserName !== 'webkit' || !tapFocuses) {
      expect(await meBar(other).evaluate((el) => el.matches(':focus-visible'))).toBe(false);
    }
    await meBar(other).click();
    await other.keyboard.press('Escape');
    await expect(other.getByTestId('my-timeline-sheet')).toHaveCount(0);
    await expect(meBar(other)).toBeFocused();

    // The phone at 320 px: no sideways page scroll
    await active.setViewportSize({ width: 320, height: 700 });
    expect(await active.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

    // A tap only selects the gap: no sheet, the TV still waits. "Zatwierdź miejsce" opens the sheet with "Zatwierdź"
    await expect(active.getByTestId('lock-in')).toHaveCount(0);
    await active.getByTestId('gap-0').click();
    await expect(active.getByTestId('gap-0')).toHaveAttribute('aria-pressed', 'true');
    await expect(active.getByTestId('title-sheet')).toBeHidden();
    await expect(host.getByTestId('pick-countdown')).toBeVisible();
    await active.getByTestId('gap-confirm').click();
    // "Znasz tytuł i wykonawcę?" first; TAK opens the sheet
    await expect(active.getByTestId('title-sheet')).toBeHidden();
    await knowTitle(active);

    // Before the reveal: nothing of the song anywhere. Taken before the lock-in: the title clock runs and WebKit on a busy
    // runner needs longer for these reads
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
    // Locked in without a typed answer: it says so and the host decides on the token
    await expect(host.getByTestId('reveal-answer-text')).toHaveText('bez odpowiedzi');
    await expect(host.getByTestId('verdict-give')).toBeVisible();
    // The phone shows no empty answer while the host decides
    await expect(active.getByTestId('phone-answer')).toHaveCount(0);
    await expect(active.getByTestId('phone-result')).toHaveAttribute('data-outcome', outcome ?? '');
    await expect(other.getByTestId('phone-result')).toContainText(name);
    // The song shows once on each phone: on the active timeline when the gap was right, else as its own row
    const songRows = (phone: typeof active) => phone.getByTestId('phone-card').filter({ hasText: title });
    await expect(songRows(active)).toHaveCount(1);
    await expect(songRows(other)).toHaveCount(1);
    if (outcome === 'right') await expect(active.getByTestId('my-timeline').getByText(title)).toBeVisible();
    await expect(host.getByTestId('next-turn')).toContainText(`Następny: ${otherName}`);
    // The host gives the token anyway: now the row shows it
    await host.getByTestId('verdict-give').click();
    await expect(active.getByTestId('phone-answer')).toHaveAttribute('data-verdict', 'given');
    await expect(active.getByTestId('phone-token-won')).toBeVisible();

    await host.getByTestId('next-turn').click();

    await expect(host.getByTestId('active-player')).toHaveText(otherName);
    await expect(other.getByTestId('my-turn')).toBeVisible();
    await expect(active.getByTestId('their-turn')).toContainText(`Teraz gra ${otherName}`);
    // The list follows the turn order, which starts anywhere: read each count from the row of its player
    const countOf = (player: string) =>
      host.getByTestId('tv-player').filter({ hasText: player }).getByTestId('tv-card-count');
    await expect(countOf(name)).toHaveText(outcome === 'right' ? '2' : '1');
    await expect(countOf(otherName)).toHaveText('1');
  },
);

test(
  'the ring of the active player on a watching phone is not inside a filter, or Safari paints the picture over its sides',
  { tag: ['@phone-only', '@ios'] },
  async ({ page, party }) => {
    const { host, phones } = await setUpTable(party, page);
    await startGame(host);
    const { other } = await activePhones(host, phones);
    await expectWholeRing(other.getByTestId('their-turn').locator('img').first());
  },
);

test(
  'the TV shows the gap a phone points at, and a reload of the host screen and of the phones in the middle of a turn keeps the turn',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { host, phones } = await setUpTable(party, page);
    await startGame(host);
    const { name, active, other } = await activePhones(host, phones);
    const timeline = host.getByTestId('tv-timeline');
    await expect(timeline.getByTestId('mystery-card')).toHaveCount(0);
    await active.getByTestId('gap-1').click();
    // A tap alone is shown on the TV too, before "Zatwierdź miejsce"
    await expect(timeline.getByTestId('mystery-card')).toHaveAttribute('data-pointed', 'true');
    await active.getByTestId('gap-confirm').click();
    // The TV shows the gap the phone points at, before the lock-in
    await expect(timeline.getByTestId('mystery-card')).toHaveAttribute('data-pointed', 'true');
    await knowTitle(active);
    await expect(host.getByTestId('title-countdown')).toBeVisible();
    await active.getByTestId('answer-title').fill('Moja piosenka');
    await active.getByTestId('answer-artist').fill('Ktoś');

    await host.reload();
    await active.reload();
    await other.reload();

    await expect(active.getByTestId('gap-1')).toHaveAttribute('aria-pressed', 'true');
    await expect(active.getByTestId('answer-title')).toHaveValue('Moja piosenka');
    await expect(active.getByTestId('answer-artist')).toHaveValue('Ktoś');
    await expect(host.getByTestId('active-player')).toHaveText(name);
    await expect(host.getByTestId('round')).toHaveText('Runda 1');
    await expect(other.getByTestId('their-turn')).toContainText(name);
    await expect(active.getByTestId('my-turn')).toBeVisible();
    // The server keeps the picked gap: the sheet is open again after the reload
    await expect(active.getByTestId('title-sheet')).toBeVisible();
    await active.getByTestId('lock-in').click();
    await expect(host.getByTestId('reveal')).toBeVisible();

    await host.reload();
    await expect(host.getByTestId('reveal')).toBeVisible();
    await expect(host.getByTestId('next-turn')).toBeEnabled();
  },
);

test(
  'a speaker problem keeps the turn waiting with a clear message and a retry',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { host } = await setUpTable(party, page);
    const picked = host.waitForResponse((res) => res.url().endsWith('/api/host/music/speaker'));
    await host.getByTestId('speaker').selectOption({ label: 'Sonos Łazienka' });
    await picked;

    await startGame(host);

    await expect(host.getByTestId('game-music-problem')).toContainText('Nie widzę tego głośnika');
    await host.getByTestId('retry-music').click();
    await expect(host.getByTestId('game-music-problem')).toContainText('Nie widzę tego głośnika');
  },
);

test.describe('with motion', () => {
  // The slide is an animation: the host screen must not ask for reduced motion
  test.use({ motion: true });

  test(
    'the "?" card slides only when it moves, not after a layout change',
    { tag: '@phone-only' },
    async ({ page, party }) => {
      const { host, phones } = await setUpTable(party, page, true);
      await startGame(host);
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
      expect(
        (
          await host.request.post('/api/host/players', {
            data: { name: 'Zosia' },
          })
        ).status(),
      ).toBe(204);
      await expect(host.getByTestId('tv-player')).toHaveCount(3);
      expect(await slides()).toBe(0);

      await active.getByTestId('gap-0').click();
      await active.getByTestId('gap-confirm').click();
      await expect(host.getByTestId('tv-timeline').getByTestId('mystery-card')).toBeVisible();
      await expect.poll(slides).toBe(1);
    },
  );
});

test(
  'a selected gap counts when the gap pick runs out: it survives a reload and the ask step opens; its timeout is NIE',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { host, phones } = await setUpTable(party, page);
    await startGame(host);
    const { active } = await activePhones(host, phones);

    // The selection is on the server once its request is answered
    await Promise.all([active.waitForResponse('**/api/player/select'), active.getByTestId('gap-1').click()]);
    await expect(active.getByTestId('gap-confirm')).toBeVisible();
    await active.reload();
    await expect(active.getByTestId('gap-1')).toHaveAttribute('aria-pressed', 'true');
    await expect(host.getByTestId('tv-timeline').getByTestId('mystery-card')).toHaveAttribute('data-pointed', 'true');

    await party.endClock();

    await expect(titleAsk(active).getByTestId('ask-clock')).toBeVisible();
    await expect(host.getByTestId('ask-countdown')).toBeVisible();
    await expect(host.getByTestId('tv-timeline').getByTestId('mystery-card')).toHaveAttribute('data-pointed', 'true');

    // No answer in time is NIE: locked in with no answer and no token, nothing for the host to judge
    await party.endClock();
    await expect(host.getByTestId('reveal')).toBeVisible();
    await expect(host.getByTestId('reveal-answer')).toHaveAttribute('data-verdict', 'none');
    await expect(host.getByTestId('verdict-give')).toHaveCount(0);
    await expect(active.getByTestId('phone-result')).toBeVisible();
  },
);

test(
  'a confirmed gap asks "Znasz tytuł i wykonawcę?", TAK opens the sheet and the title clock; when it runs out the gap is locked with no answer',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { host, phones } = await setUpTable(party, page);
    await startGame(host);
    const { name, active, other } = await activePhones(host, phones);
    await expect(host.getByTestId('pick-countdown')).toBeVisible();

    await active.getByTestId('gap-0').click();
    await active.getByTestId('gap-confirm').click();

    // "Znasz tytuł i wykonawcę?": the phone asks with its own clock; the TV and the other phone say so
    await expect(titleAsk(active)).toContainText('Tak: masz 20 s, żeby wpisać.');
    await expect(titleAsk(active).getByTestId('ask-clock')).toBeVisible();
    await expect(host.getByTestId('turn-state')).toHaveText(`${name}: zna tytuł?`);
    await expect(host.getByTestId('ask-countdown')).toBeVisible();
    await expect(other.getByTestId('their-turn')).toContainText('Myśli, czy zna tytuł.');
    await knowTitle(active);

    // The sheet: my pick between its neighbours, the "?" card, the fields and the title clock
    await expect(active.getByTestId('title-sheet')).toBeVisible();
    await expect(active.getByTestId('title-sheet').getByTestId('title-clock')).toContainText('Czas na odpowiedź');
    await expect(active.getByTestId('sheet-gap')).toContainText('przed ');
    await active.getByTestId('answer-title').fill('abc');
    // The TV and the other phone say who is typing; the steal window waits for the lock-in
    await expect(host.getByTestId('title-countdown')).toContainText('Wpisuje tytuł…');
    await expect(host.getByTestId('active-player')).toHaveText(name);
    await expect(host.getByTestId('pick-countdown')).toHaveCount(0);
    await expect(host.getByTestId('turn-state')).toHaveCount(0);
    await expect(host.getByTestId('steal-countdown')).toHaveCount(0);
    await expect(other.getByTestId('their-turn')).toContainText('Wpisuje tytuł i wykonawcę');

    await party.endClock();

    // Time is up: locked in with no answer, whatever was typed
    await expect(host.getByTestId('reveal')).toBeVisible();
    await expect(host.getByTestId('reveal-answer-text')).toHaveText('bez odpowiedzi');
    await expect(active.getByTestId('title-sheet')).toHaveCount(0);
    await expect(active.getByTestId('phone-result')).toBeVisible();
  },
);
