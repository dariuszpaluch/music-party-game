import type { Locator, Page } from '@playwright/test';

import { expect, expectTokens, knowTitle, meBar, startGame, stopPageClock, test } from './support';
import { activePhones, collectAnswers, FIXTURE_SPOTIFY_IDS, receivedBy, setUpTable } from './table';

const RESULTS_SHEET_DELAY_MS = 5_000;

const turnCard = async (page: Page): Promise<{ title: string; artist: string; year: number }> =>
  (await (await page.request.get('/__e2e/turn-card')).json()) as { title: string; artist: string; year: number };

const sayAnswer = async (phone: Page): Promise<void> => {
  await phone.getByTestId('position-0').click();
  await phone.getByTestId('confirm-selection').click();
  await knowTitle(phone);
  await phone.getByTestId('give-answer').click();
};

test(
  'the Phone host gives the Verdict on the phone, for another player and in their own Turn',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv, phones } = await setUpTable(party, page);
    expect((await page.request.post('/api/host/game/settings', { data: { answerMode: 'voice' } })).status()).toBe(204);
    await startGame(tv);
    const { name, active, otherName, other: phoneHost } = await activePhones(tv, phones);

    await tv.getByTestId('game-settings-open').click();
    await expect(tv.getByTestId('phone-host')).toHaveValue('');
    await tv.getByTestId('phone-host').selectOption({ label: otherName });
    await tv.getByTestId('settings-close').click();

    const firstCard = await turnCard(page);
    await sayAnswer(active);

    const verdict = phoneHost.getByTestId('phone-verdict');
    await expect(verdict).toContainText(`Odpowiedź: ${name}`);
    await expect(phoneHost.getByTestId('phone-verdict-right-answer')).toContainText(firstCard.title);
    await expect(active.getByTestId('phone-verdict')).toHaveCount(0);
    await expect(tv.getByTestId('verdict-give')).toBeVisible();

    await phoneHost.getByTestId('phone-verdict-give').click();

    await expect(tv.getByTestId('reveal-answer')).toHaveAttribute('data-verdict', 'given');
    await expect(tv.getByTestId('verdict-give')).toHaveCount(0);
    await expect(verdict).toHaveCount(0);
    await expectTokens(active, 3);

    await tv.getByTestId('next-turn').click();
    await expect(tv.getByTestId('active-player')).toHaveText(otherName);
    const ownCard = await turnCard(page);
    await sayAnswer(phoneHost);

    await expect(verdict).toContainText('Twoja odpowiedź');
    await expect(verdict).not.toContainText(/łaś|łeś/);
    await expect(phoneHost.getByTestId('phone-verdict-right-answer')).toContainText(ownCard.title);
    await phoneHost.getByTestId('phone-verdict-no').click();

    await expect(tv.getByTestId('reveal-answer')).toHaveAttribute('data-verdict', 'none');
    await expect(verdict).toHaveCount(0);
    await expectTokens(phoneHost, 2);

    await phoneHost.getByTestId('host-sheet-open').click();
    await phoneHost.getByTestId('host-sheet-accept').click();
    await expect(tv.getByTestId('reveal-answer')).toHaveAttribute('data-verdict', 'given');
    await expect(phoneHost.getByTestId('host-sheet')).toHaveCount(0);
    await expectTokens(phoneHost, 3);
  },
);

test(
  'the Phone host pauses, resumes and presses Next in the Host sheet',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv, phones } = await setUpTable(party, page);
    expect((await page.request.post('/api/host/game/settings', { data: { answerMode: 'voice' } })).status()).toBe(204);
    await startGame(tv);
    const { active, otherName, other: phoneHost } = await activePhones(tv, phones);
    await expect(phoneHost.getByTestId('host-sheet-open')).toHaveCount(0);
    await tv.getByTestId('game-settings-open').click();
    await tv.getByTestId('phone-host').selectOption({ label: otherName });
    await tv.getByTestId('settings-close').click();
    await expect(active.getByTestId('host-sheet-open')).toHaveCount(0);
    const sheet = phoneHost.getByTestId('host-sheet');

    await phoneHost.getByTestId('host-sheet-open').click();
    expect(await sheet.evaluate(({ scrollWidth, clientWidth }) => scrollWidth - clientWidth)).toBe(0);
    await sheet.getByTestId('pause-toggle').click();

    await expect(sheet).toHaveCount(0);
    await expect(tv.getByTestId('paused-cover')).toBeVisible();
    await expect(active.getByTestId('phone-paused')).toBeVisible();

    await phoneHost.getByTestId('host-sheet-open').click();
    await expect(sheet.getByTestId('next-turn')).toBeDisabled();
    await sheet.getByTestId('pause-toggle').click();

    await expect(tv.getByTestId('paused-cover')).toHaveCount(0);
    await sayAnswer(active);
    await phoneHost.getByTestId('host-sheet-open').click();
    await sheet.getByTestId('next-turn').click();

    await expect(sheet).toHaveCount(0);
    await expect(tv.getByTestId('active-player')).toHaveText(otherName);
  },
);

test(
  'the Phone host omits the song for free in every step of their own Turn, also with no Token left',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv, phones } = await setUpTable(party, page, true);
    expect((await page.request.post('/api/host/game/settings', { data: { answerMode: 'voice' } })).status()).toBe(204);
    await startGame(tv);
    const { name, active: phoneHost } = await activePhones(tv, phones);
    await tv.getByTestId('game-settings-open').click();
    await tv.getByTestId('phone-host').selectOption({ label: name });
    await tv.getByTestId('settings-close').click();
    const screen = phoneHost.getByTestId('phone-game');

    const omitSong = async (): Promise<void> => {
      const { title } = await turnCard(page);
      await phoneHost.getByTestId('host-sheet-open').click();
      await phoneHost.getByTestId('omit-song').click();
      await expect(phoneHost.getByTestId('host-sheet')).toHaveCount(0);
      await expect.poll(async () => (await turnCard(page)).title).not.toBe(title);
      await expect(screen).toHaveAttribute('data-screen', 'selection');
      await expect(tv.getByTestId('active-player')).toHaveText(name);
    };

    for (const tokens of [1, 0]) {
      await phoneHost.getByTestId('skip').click();
      await phoneHost.getByTestId('ask-yes').click();
      await expectTokens(phoneHost, tokens);
    }

    await expect(phoneHost.getByTestId('skip')).toBeDisabled();
    await omitSong();

    await phoneHost.getByTestId('position-0').click();
    await phoneHost.getByTestId('confirm-selection').click();
    await expect(screen).toHaveAttribute('data-screen', 'ask');
    await omitSong();

    await phoneHost.getByTestId('position-0').click();
    await phoneHost.getByTestId('confirm-selection').click();
    await knowTitle(phoneHost);
    await expect(screen).toHaveAttribute('data-screen', 'say');
    await omitSong();

    await sayAnswer(phoneHost);
    await expect(phoneHost.getByTestId('phone-verdict')).toBeVisible();
    await omitSong();
    await expectTokens(phoneHost, 0);
  },
);

const loadedSheetFiles = (phone: Page): Promise<string[]> =>
  phone.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .map(({ name }) => name)
      .filter((name) => name.includes('PhoneHostWindows')),
  );

test(
  'End game in the Settings of the phone keeps the Host sheet open in the Lobby, until a reload',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv, phones } = await setUpTable(party, page);
    await startGame(tv);
    const { active, otherName, other: phoneHost } = await activePhones(tv, phones);
    await tv.getByTestId('game-settings-open').click();
    await tv.getByTestId('phone-host').selectOption({ label: otherName });
    await tv.getByTestId('settings-close').click();
    const sheet = phoneHost.getByTestId('host-sheet');

    await phoneHost.getByTestId('host-sheet-open').click();
    await sheet.getByTestId('host-sheet-settings').click();
    await sheet.getByTestId('end-game').click();
    await sheet.getByTestId('confirm-yes').click();

    await expect(tv.getByTestId('player-count')).toBeVisible();
    await expect(phoneHost.getByTestId('phone-lobby')).toBeVisible();
    await expect(sheet.getByTestId('next-turn')).toHaveCount(0);
    await sheet.getByTestId('host-sheet-players').click();
    await expect(sheet.getByTestId('dialog-player')).toHaveCount(2);
    await expect(active.getByTestId('phone-lobby')).toBeVisible();
    expect(await loadedSheetFiles(phoneHost)).not.toEqual([]);
    expect(await loadedSheetFiles(active)).toEqual([]);

    await phoneHost.reload();
    await expect(phoneHost.getByTestId('host-sheet-open')).toBeVisible();
    await expect(sheet).toHaveCount(0);
  },
);

const changeShows = async (from: Locator, on: Locator, [speaker, reveal, quiet]: string[]): Promise<void> => {
  await from.getByTestId('speaker').selectOption(speaker);
  await expect(on.getByTestId('speaker')).toHaveValue(speaker);

  for (const [slider, percent] of [
    ['reveal-volume', reveal],
    ['quiet-volume', quiet],
  ]) {
    await from.getByTestId(slider).fill(percent);
    await expect(on.getByTestId(`${slider}-value`)).toHaveText(`${percent}%`);
  }
};

test(
  'the Phone host changes the Speaker and both volumes in the Lobby and in the game, and each screen shows the change of the other',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv, phones } = await setUpTable(party, page);
    const phoneHost = phones.Kasia;
    const sheetMusic = phoneHost.getByTestId('host-sheet-music');
    const lastCall = async () => (await party.speakerCalls()).at(-1);
    await tv.getByTestId('settings-open').click();
    await tv.getByTestId('phone-host').selectOption({ label: 'Kasia' });

    await phoneHost.getByTestId('host-sheet-open').click();
    await changeShows(sheetMusic, tv.getByTestId('tv-lobby'), ['sonos-kuchnia', '70', '15']);
    await expect.poll(lastCall).toEqual({ action: 'setVolume', deviceId: 'sonos-kuchnia', percent: 15 });

    await tv.getByTestId('settings-close').click();
    await startGame(tv);
    await tv.getByTestId('game-settings-open').click();
    await phoneHost.getByTestId('host-sheet-open').click();
    await changeShows(sheetMusic, tv.getByTestId('game-settings'), ['sonos-salon', '80', '20']);
    await expect.poll(lastCall).toEqual({ action: 'setVolume', deviceId: 'sonos-salon', percent: 20 });

    await changeShows(tv.getByTestId('game-settings'), sheetMusic, ['sonos-kuchnia', '60', '10']);
  },
);

test(
  'the Phone host chooses the Collections and sets the Target in the Lobby, each screen shows the change of the other, and a game starts with them',
  { tag: '@phone-only' },
  async ({ page, party }) => {
    const { tv, phones } = await setUpTable(party, page);
    const phoneHost = phones.Kasia;
    const answers = collectAnswers(phoneHost);
    await tv.getByTestId('settings-open').click();
    await tv.getByTestId('phone-host').selectOption({ label: 'Kasia' });
    await tv.getByTestId('settings-close').click();
    const sheet = phoneHost.getByTestId('host-sheet');
    const phoneSum = sheet.getByTestId('collections-summary');
    const tvSum = tv.getByTestId('collections-summary');

    await phoneHost.getByTestId('host-sheet-open').click();
    await expect(phoneSum).toHaveText('2 kolekcje · 4 piosenki');
    await expect(sheet.getByTestId('songs-open-lobby')).toHaveCount(0);

    await sheet.getByTestId('collection-fx-sunny').click();
    await expect(phoneSum).toHaveText('3 kolekcje · 13 piosenek');
    await expect(tvSum).toHaveText('3 kolekcje · 13 piosenek');
    await sheet.getByTestId('collection-fx-oldies').click();
    await expect(tv.getByTestId('collection-fx-oldies')).toHaveAttribute('aria-pressed', 'false');

    await tv.getByTestId('collection-fx-mixed').click();
    await expect(phoneSum).toHaveText('1 kolekcja · 10 piosenek');

    await sheet.getByTestId('target').fill('6');
    await expect(tv.getByTestId('target-summary')).toHaveText('Gramy do 6 kart');

    await phoneHost.setViewportSize({ width: 320, height: 568 });
    expect(await sheet.evaluate(({ scrollWidth, clientWidth }) => scrollWidth - clientWidth)).toBe(0);
    const received = await receivedBy(phoneHost, answers);
    expect(FIXTURE_SPOTIFY_IDS.filter((id) => received.includes(id))).toEqual([]);

    await startGame(tv);
    await phoneHost.getByTestId('host-sheet-open').click();
    await expect(sheet.getByTestId('next-turn')).toBeVisible();
    await expect(sheet.getByTestId('collections')).toHaveCount(0);
    await expect(sheet.getByTestId('target')).toHaveCount(0);
  },
);

test(
  'the Phone host goes from the results to the first Turn of the next game with only the phone',
  { tag: '@phone-only' },
  async ({ page: phoneHost, party }) => {
    const { tv, phones } = await setUpTable(party, phoneHost);
    await tv.getByTestId('settings-open').click();
    await tv.getByTestId('phone-host').selectOption({ label: 'Kasia' });
    await tv.getByTestId('settings-close').click();
    await startGame(tv);
    const sheet = phoneHost.getByTestId('host-sheet');

    const pressNext = async (text: RegExp): Promise<void> => {
      await party.endClock();
      await phoneHost.getByTestId('host-sheet-open').click();
      await expect(sheet.getByTestId('next-turn')).toContainText(text);
      await sheet.getByTestId('next-turn').click();
      await expect(sheet).toHaveCount(0);
    };

    await pressNext(/Następny/);
    await stopPageClock(phoneHost);
    await pressNext(/Pokaż wyniki/);

    await expect(phoneHost.getByTestId('phone-end')).toBeVisible();
    await expect(tv.getByTestId('tv-end')).toBeVisible();
    await stopPageClock(tv);
    await expect(sheet).toHaveCount(0);
    await phoneHost.clock.runFor(RESULTS_SHEET_DELAY_MS);
    await expect(sheet).toBeVisible();
    await phoneHost.clock.resume();

    await sheet.getByTestId('ranking-end-game').click();
    await sheet.getByTestId('confirm-yes').click();
    await expect(phoneHost.getByTestId('phone-lobby')).toBeVisible();
    await expect(sheet.getByTestId('collections-summary')).toHaveText('2 kolekcje · 4 piosenki');

    for (const code of ['fx-sunny', 'fx-oldies', 'fx-mixed']) {
      await sheet.getByTestId(`collection-${code}`).click();
    }

    await expect(sheet.getByTestId('collections-summary')).toHaveText('1 kolekcja · 10 piosenek');
    await sheet.getByTestId('start-game').click();
    await expect(tv.getByTestId('intro')).toBeVisible();
    await phoneHost.getByTestId('window-above-sheet').getByTestId('intro-go').click();

    await expect(phoneHost.getByTestId('phone-game')).toBeVisible();
    await expect(phoneHost.getByTestId('window-above-sheet')).toHaveCount(0);
    await expect(sheet).toHaveCount(0);
    const { active } = await activePhones(tv, phones);
    await expect(active.getByTestId('selection-timeline')).toBeVisible();
    await expect(tv.getByTestId('tv-game')).toContainText('Sunny Days');

    for (const phone of Object.values(phones)) {
      await expect(meBar(phone)).toHaveAccessibleName(/Masz 1 kartę /);
      await expectTokens(phone, 2);
    }
  },
);
