import type { Page } from '@playwright/test';

import { expect, expectWholeRing, knowTitle, meBar, startGame, test, askStep, answerStep } from './support';
import { activePhones, collectAnswers, FIXTURE_SPOTIFY_IDS, receivedBy, setUpTable } from './table';

const giveAnswerOnSafari = async (phone: Page): Promise<void> => {
  const button = phone.getByTestId('give-answer');
  await expect(async () => {
    await button.dispatchEvent('click');
    await expect(button).toBeHidden({ timeout: 5_000 });
  }).toPass();
};

test(
  'the host starts, the active phone gives the Answer, the TV reveals, and "Next" gives the other phone the turn',
  { tag: ['@phone-only', '@ios'] },
  async ({ page, party, browserName }) => {
    const { tv, phones } = await setUpTable(party, page);
    const answers = {
      tv: collectAnswers(tv),
      Kasia: collectAnswers(phones.Kasia),
      Ola: collectAnswers(phones.Ola),
    };

    await startGame(tv);

    await expect(tv.getByTestId('tv-game')).toBeVisible();
    await expect(tv.getByTestId('round')).toHaveText('Runda 1');
    await expect(tv.getByTestId('tv-card-count')).toHaveText(['1', '1']);
    await expect(tv.getByTestId('tv-podium')).toHaveCount(0);
    await expect(tv.getByTestId('selection-countdown')).toContainText('Wybiera miejsce');
    await expect(tv.getByTestId('selection-countdown').getByRole('timer')).toHaveAccessibleName(/^\d+ s$/);
    await expect(tv.getByTestId('turn-state')).toHaveCount(0);
    await expect(tv.getByTestId('mystery-card')).toHaveCount(0);
    await expect(tv.getByTestId('next-turn')).toBeDisabled();
    const { name, active, otherName, other } = await activePhones(tv, phones);
    await expect(tv.getByTestId('tv-next')).toHaveCount(1);
    await expect(tv.getByTestId('tv-player').filter({ hasText: otherName }).getByTestId('tv-next')).toHaveText(
      'następny',
    );
    await expect(active.getByTestId('my-turn')).toContainText('Gdzie pasuje piosenka?');
    await expect(other.getByTestId('their-turn')).toContainText(`Teraz gra ${name}`);
    await expect(other.getByTestId('their-turn')).toContainText('Wybiera miejsce dla piosenki.');
    await expectWholeRing(other.getByTestId('their-turn').locator('img').first());
    await expect(other.getByRole('radio', { name: 'EN', exact: true })).toHaveCount(0);
    await expect(active.getByRole('radio', { name: 'EN', exact: true })).toHaveCount(0);
    await expect(other.getByTestId('rules-open')).toHaveCount(0);
    await expect(active.getByTestId('rules-open')).toHaveCount(0);
    await other.evaluate(() => {
      const probe = document.createElement('button');
      probe.dataset.testid = 'focus-probe';
      probe.textContent = 'probe';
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

    await active.setViewportSize({ width: 320, height: 700 });
    expect(await active.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

    await expect(active.getByTestId('give-answer')).toHaveCount(0);
    await active.getByTestId('position-0').click();
    await expect(active.getByTestId('position-0')).toHaveAttribute('aria-pressed', 'true');
    await expect(answerStep(active)).toBeHidden();
    await expect(tv.getByTestId('selection-countdown')).toBeVisible();
    await active.getByTestId('confirm-selection').click();
    await expect(answerStep(active)).toBeHidden();
    await knowTitle(active);

    const beforeReveal = {
      tv: await receivedBy(tv, answers.tv),
      Kasia: await receivedBy(phones.Kasia, answers.Kasia),
      Ola: await receivedBy(phones.Ola, answers.Ola),
    };
    await giveAnswerOnSafari(active);

    await expect(tv.getByTestId('reveal')).toBeVisible();
    const title = (await tv.getByTestId('reveal-title').textContent()) ?? '';
    const artist = (await tv.getByTestId('reveal-artist').textContent()) ?? '';
    const year = (await tv.getByTestId('reveal-year').textContent()) ?? '';
    expect(year).toMatch(/^\d{4}$/);

    for (const received of Object.values(beforeReveal)) {
      expect(received).toContain('"phase":"playing"');
      [title, artist, `"year":${year}`, ...FIXTURE_SPOTIFY_IDS].forEach((secret) =>
        expect(received).not.toContain(secret),
      );
    }

    const outcome = await tv.getByTestId('reveal').getAttribute('data-outcome');
    await expect(tv.getByTestId('reveal-outcome')).toHaveText(outcome === 'right' ? 'dobre miejsce' : 'złe miejsce');
    await expect(tv.getByTestId('reveal-answer-text')).toHaveText('bez odpowiedzi');
    await expect(tv.getByTestId('verdict-give')).toBeVisible();
    await expect(active.getByTestId('phone-token-won')).toHaveCount(0);
    await expect(active.getByTestId('phone-result')).toHaveAttribute('data-outcome', outcome ?? '');
    await expect(other.getByTestId('phone-result')).toContainText(name);
    const songRows = (phone: typeof active) => phone.getByTestId('phone-card').filter({ hasText: title });
    await expect(songRows(active)).toHaveCount(1);
    await expect(songRows(other)).toHaveCount(1);
    await expect(tv.getByTestId('next-turn')).toContainText(`Następny: ${otherName}`);
    await tv.getByTestId('verdict-give').click();
    await expect(active.getByTestId('phone-token-won')).toHaveText('+1 żeton');
    const podium = tv.getByTestId('tv-podium');
    await expect(podium).toBeVisible();
    await expect(podium.getByTestId('podium-leader')).toHaveText(name);
    await expect(podium.getByRole('listitem').first()).toHaveAccessibleName(new RegExp(`^1\\. miejsce: ${name}, `));

    await tv.getByTestId('next-turn').click();

    await expect(tv.getByTestId('active-player')).toHaveText(otherName);
    await expect(other.getByTestId('my-turn')).toBeVisible();
    await expect(active.getByTestId('their-turn')).toContainText(`Teraz gra ${otherName}`);
    const countOf = (player: string) =>
      tv.getByTestId('tv-player').filter({ hasText: player }).getByTestId('tv-card-count');
    await expect(countOf(name)).toHaveText(outcome === 'right' ? '2' : '1');
    await expect(countOf(otherName)).toHaveText('1');
  },
);

test(
  'the TV shows each tap of the active player as the "?" card and then the Confirmed selection, and a reload of the TV and of the phones in the middle of a turn keeps the turn',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv, phones } = await setUpTable(party, page);
    await startGame(tv);
    const { name, active, other } = await activePhones(tv, phones);
    const timeline = tv.getByTestId('tv-timeline');
    const mystery = timeline.getByTestId('mystery-card');
    const chip = mystery.getByTestId('mystery-player');
    const places = timeline.locator('[data-testid="tv-card"], [data-testid="mystery-card"]');
    await expect(timeline.getByTestId('tv-card')).toHaveCount(1);
    await expect(mystery).toHaveCount(0);

    await active.getByTestId('position-0').click();
    await expect(places).toHaveCount(2);
    await expect(places.nth(0)).toHaveAttribute('data-state', 'selection');
    await expect(chip).toHaveText(name);
    await expect(other.getByTestId('their-turn')).toContainText('Wybiera miejsce dla piosenki.');

    await active.getByTestId('position-1').click();
    await expect(places.nth(1)).toHaveAttribute('data-state', 'selection');
    await expect(mystery).toHaveCount(1);
    await expect(chip).toHaveText(name);
    await expect(mystery.getByTestId('mystery-face')).toHaveCSS('animation-name', 'none');

    await active.getByTestId('confirm-selection').click();
    await expect(places.nth(1)).toHaveAttribute('data-state', 'confirmed');
    await expect(chip).toHaveText(name);
    await knowTitle(active);
    await expect(tv.getByTestId('answer-step-countdown')).toBeVisible();
    await active.getByTestId('answer-title').fill('Moja piosenka');
    await active.getByTestId('answer-artist').fill('Ktoś');

    await tv.reload();
    await active.reload();
    await other.reload();

    await expect(active.getByTestId('answer-title')).toHaveValue('Moja piosenka');
    await expect(active.getByTestId('answer-artist')).toHaveValue('Ktoś');
    await expect(tv.getByTestId('active-player')).toHaveText(name);
    await expect(tv.getByTestId('round')).toHaveText('Runda 1');
    await expect(other.getByTestId('their-turn')).toContainText(name);
    await expect(answerStep(active)).toBeVisible();
    await active.getByTestId('give-answer').click();
    await expect(tv.getByTestId('reveal')).toBeVisible();

    await tv.reload();
    await expect(tv.getByTestId('reveal')).toBeVisible();
    await expect(tv.getByTestId('next-turn')).toBeEnabled();
  },
);

test(
  'a speaker problem keeps the turn waiting with a clear message and a retry',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv } = await setUpTable(party, page);
    const picked = tv.waitForResponse((res) => res.url().endsWith('/api/host/music/speaker'));
    await tv.getByTestId('speaker').selectOption({ label: 'Sonos Łazienka' });
    await picked;

    await startGame(tv);

    await expect(tv.getByTestId('game-music-problem')).toContainText('Nie widzę tego głośnika');
    await tv.getByTestId('retry-music').click();
    await expect(tv.getByTestId('game-music-problem')).toContainText('Nie widzę tego głośnika');
  },
);

test(
  'a Spotify login that is lost during a game: the host logs in from the banner and the song plays in the same game',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv, phones } = await setUpTable(party, page);
    const banner = tv.getByTestId('game-music-problem');
    const lastActions = async () => (await party.speakerCalls()).slice(-2).map(({ action }) => action);

    const loginFromBanner = async (): Promise<void> => {
      await expect(tv.getByTestId('retry-music')).toHaveCount(0);
      const calls = (await party.speakerCalls()).length;
      await banner.getByRole('button', { name: 'Połącz Spotify' }).click();
      await expect(banner).toHaveCount(0);
      expect((await party.speakerCalls()).length).toBe(calls + 2);
      expect(await lastActions()).toEqual(['setVolume', 'play']);
    };

    await startGame(tv);
    const { name, active } = await activePhones(tv, phones);

    await party.loseSpotifyLogin();
    await tv.getByTestId('seek-forward').click();
    await expect(banner).toContainText('Spotify nie jest połączone');
    await tv.goto('/admin?spotify=failed');
    await expect(banner).toContainText('Nie udało się zalogować do Spotify');
    expect(tv.url()).not.toContain('spotify=');
    await loginFromBanner();
    await expect(tv.getByTestId('active-player')).toHaveText(name);
    await expect(tv.getByTestId('tv-game')).toHaveAttribute('data-step', 'placing');

    await party.loseSpotifyLogin();
    await active.getByTestId('position-0').click();
    await active.getByTestId('confirm-selection').click();
    await knowTitle(active);
    await active.getByTestId('give-answer').click();
    await expect(tv.getByTestId('reveal')).toBeVisible();
    await loginFromBanner();
    await expect(tv.getByTestId('reveal')).toBeVisible();
  },
);

test(
  'the retry in the Reveal keeps the banner on the same speaker, and the song plays at once on a working one',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv, phones } = await setUpTable(party, page);
    const banner = tv.getByTestId('game-music-problem');
    const lastActions = async () => (await party.speakerCalls()).slice(-2).map(({ action }) => action);

    const pickSpeaker = async (label: string): Promise<void> => {
      await tv.getByTestId('game-settings-open').click();
      const picked = tv.waitForResponse((res) => res.url().endsWith('/api/host/music/speaker'));
      await tv.getByTestId('speaker').selectOption({ label });
      await picked;
      await tv.getByTestId('settings-close').click();
    };

    await startGame(tv);
    const { active } = await activePhones(tv, phones);
    await active.getByTestId('position-0').click();
    await active.getByTestId('confirm-selection').click();
    await knowTitle(active);
    await pickSpeaker('Sonos Łazienka');
    await active.getByTestId('give-answer').click();
    await expect(tv.getByTestId('reveal')).toBeVisible();
    await expect(banner).toContainText('Nie widzę tego głośnika');
    await expect(tv.getByTestId('retry-music')).toBeVisible();
    const answer = (await tv.getByTestId('reveal-answer').boundingBox())!;
    const footer = (await tv.locator('footer').boundingBox())!;
    expect(answer.y + answer.height).toBeLessThanOrEqual(footer.y);

    await tv.getByTestId('retry-music').click();
    await expect(tv.getByTestId('retry-music')).toBeEnabled();
    await expect(banner).toContainText('Nie widzę tego głośnika');

    await pickSpeaker('Sonos Kuchnia');

    await expect(banner).toHaveCount(0);
    expect(await lastActions()).toEqual(['setVolume', 'play']);
  },
);

test.describe('with motion', () => {
  test.use({ motion: true });

  test(
    'a card of the timeline slides only when the "?" card goes in before it, not after a layout change, and the "?" card pulses until "Zatwierdź"',
    { tag: '@phone-only' },
    async ({ page, party }) => {
      const { tv, phones } = await setUpTable(party, page, true);
      await startGame(tv);
      const { active } = await activePhones(tv, phones);
      await tv.evaluate(() => {
        const flips: string[] = [];
        Object.assign(window, { flips });
        const animate = Element.prototype.animate;

        Element.prototype.animate = function (this: Element, ...args: Parameters<Element['animate']>) {
          const key = (this as HTMLElement).dataset.flip;

          if (key) {
            flips.push(key);
          }

          return animate.apply(this, args);
        };
      });
      const slides = () => tv.evaluate(() => (window as unknown as { flips: string[] }).flips);

      await tv.setViewportSize({ width: 1300, height: 810 });
      await tv.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      expect(
        (
          await tv.request.post('/api/host/players', {
            data: { name: 'Zosia' },
          })
        ).status(),
      ).toBe(204);
      await expect(tv.getByTestId('tv-player')).toHaveCount(3);
      expect(await slides()).toEqual([]);

      const mystery = tv.getByTestId('tv-timeline').getByTestId('mystery-card');
      const runningPulses = () =>
        mystery
          .getByTestId('mystery-face')
          .evaluate((face) => face.getAnimations().filter(({ playState }) => playState === 'running').length);
      await active.getByTestId('position-0').click();
      await expect(mystery).toHaveAttribute('data-state', 'selection');
      await expect.poll(slides).toEqual(['card-0']);
      expect(await runningPulses()).toBe(1);

      expect((await tv.request.post('/api/host/players', { data: { name: 'Marek' } })).status()).toBe(204);
      await expect(tv.getByTestId('tv-player')).toHaveCount(4);
      expect(await runningPulses(), 'a new view keeps the pulse').toBe(1);

      await active.getByTestId('confirm-selection').click();
      await expect(mystery).toHaveAttribute('data-state', 'confirmed');
      expect(await runningPulses()).toBe(0);
      expect(await slides()).toEqual(['card-0']);
    },
  );
});

test(
  'a Selection counts when the Selection clock runs out: it survives a reload and the ask step opens; its timeout is NIE',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv, phones } = await setUpTable(party, page);
    await startGame(tv);
    const { active } = await activePhones(tv, phones);

    await Promise.all([active.waitForResponse('**/api/player/select'), active.getByTestId('position-1').click()]);
    await expect(active.getByTestId('confirm-selection')).toBeVisible();
    await active.reload();
    await expect(active.getByTestId('position-1')).toHaveAttribute('aria-pressed', 'true');
    const mystery = tv.getByTestId('tv-timeline').getByTestId('mystery-card');
    await expect(mystery).toHaveAttribute('data-state', 'selection');

    await party.endClock();

    await expect(askStep(active).getByTestId('ask-clock')).toBeVisible();
    await expect(tv.getByTestId('ask-countdown')).toBeVisible();
    await expect(mystery).toHaveAttribute('data-state', 'confirmed');

    await party.endClock();
    await expect(tv.getByTestId('reveal')).toBeVisible();
    await expect(tv.getByTestId('reveal-answer')).toHaveAttribute('data-verdict', 'none');
    await expect(tv.getByTestId('verdict-give')).toHaveCount(0);
    await expect(active.getByTestId('phone-result')).toBeVisible();
  },
);

test('"Zatwierdź" does not wait for a tap that gets no answer', { tag: '@phone-only' }, async ({ page, party }) => {
  const { tv, phones } = await setUpTable(party, page);
  await startGame(tv);
  const { active } = await activePhones(tv, phones);
  await active.route('**/api/player/select', () => undefined);

  await active.getByTestId('position-0').click();
  await active.getByTestId('position-1').click();
  await active.getByTestId('confirm-selection').click();

  await expect(askStep(active)).toBeVisible();
  await expect(tv.getByTestId('tv-timeline').getByTestId('mystery-card')).toHaveAttribute('data-state', 'confirmed');
});

test(
  'a confirmed position asks "Znasz tytuł i wykonawcę?", TAK opens the typing screen and the Answer step clock; when it runs out the position is sent with no answer',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv, phones } = await setUpTable(party, page);
    await startGame(tv);
    const { name, active, other } = await activePhones(tv, phones);
    await expect(tv.getByTestId('selection-countdown')).toBeVisible();

    await active.getByTestId('position-0').click();
    await active.getByTestId('confirm-selection').click();

    await expect(askStep(active)).toContainText('Tak: masz 20 s, żeby wpisać.');
    await expect(askStep(active).getByTestId('ask-clock')).toBeVisible();
    await expect(tv.getByTestId('turn-state')).toHaveText(`${name}: zna tytuł?`);
    await expect(tv.getByTestId('ask-countdown')).toBeVisible();
    await expect(other.getByTestId('their-turn')).toContainText('Myśli, czy zna tytuł.');
    await knowTitle(active);

    await expect(answerStep(active)).toContainText('Wpisz tytuł i wykonawcę');
    await expect(answerStep(active)).toContainText('Za dobrą odpowiedź: 1 żeton.');
    await expect(active.getByTestId('answer-step-clock')).toBeVisible();
    await expect(active.getByTestId('give-answer')).toHaveText('Wyślij');
    await active.getByTestId('answer-title').fill('abc');
    await expect(tv.getByTestId('answer-step-countdown')).toContainText('Wpisuje tytuł…');
    await expect(tv.getByTestId('answer-step-countdown').getByRole('timer')).toHaveAccessibleName(/^\d+ s$/);
    await expect(tv.getByTestId('tv-timeline').getByTestId('mystery-card')).toHaveAttribute('data-state', 'confirmed');
    await expect(tv.getByTestId('active-player')).toHaveText(name);
    await expect(tv.getByTestId('selection-countdown')).toHaveCount(0);
    await expect(tv.getByTestId('turn-state')).toHaveText(`${name} wpisuje tytuł`);
    await expect(tv.getByTestId('steal-countdown')).toHaveCount(0);
    await expect(other.getByTestId('their-turn')).toContainText('Wpisuje tytuł.');

    await party.endClock();

    await expect(tv.getByTestId('reveal')).toBeVisible();
    await expect(tv.getByTestId('reveal-answer-text')).toHaveText('bez odpowiedzi');
    await expect(answerStep(active)).toHaveCount(0);
    await expect(active.getByTestId('phone-result')).toBeVisible();
  },
);
