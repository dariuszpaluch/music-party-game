import type { Page } from '@playwright/test';

import { expect, startGame, type Party } from './support';

/** The fixture collections fx-oldies + fx-mixed. No view may ever hold one. */
export const FIXTURE_SPOTIFY_IDS = [
  'AAAAAAAAAAAAAAAAAAAAA1',
  'AAAAAAAAAAAAAAAAAAAAA2',
  'AAAAAAAAAAAAAAAAAAAAA3',
  'BBBBBBBBBBBBBBBBBBBBB1',
];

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

export const receivedBy = async (page: Page, answers: string[]): Promise<string> =>
  [...(await page.evaluate(() => (window as unknown as { __views: string[] }).__views)), ...answers].join('\n');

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

export const joinAs = async (phone: Page, name: string): Promise<void> => {
  await phone.getByTestId('name-input').fill(name);
  await phone.getByTestId('join-button').click();
  await expect(phone.getByTestId('my-name')).toHaveText(name);
};

export const setUpTable = async (party: Party, page: Page, bigDeck = false) => {
  await page.addInitScript(RECORD_VIEWS);
  const tv = await party.openTv();
  await tv.addInitScript(RECORD_VIEWS);
  await tv.reload();
  const ola = await party.openPhone();
  await ola.addInitScript(RECORD_VIEWS);
  await ola.reload();
  await page.goto('/');
  await joinAs(page, 'Kasia');
  await joinAs(ola, 'Ola');
  await tv.getByTestId('spotify-connect').click();
  await expect(tv.getByTestId('spotify-state')).toHaveText('Spotify');
  const picked = tv.waitForResponse((res) => res.url().endsWith('/api/host/music/speaker'));
  await tv.getByTestId('speaker').selectOption({ label: 'Sonos Salon' });
  await picked;
  await tv.getByTestId('collection-fx-mixed').click();
  await expect(tv.getByTestId('collections-summary')).toHaveText('2 kolekcje · 4 piosenki');

  if (bigDeck) {
    await tv.getByTestId('collection-fx-sunny').click();
    await expect(tv.getByTestId('collections-summary')).toHaveText('3 kolekcje · 13 piosenek');
  }

  return { tv, phones: { Kasia: page, Ola: ola } as Record<string, Page> };
};

export const activePhones = async (tv: Page, phones: Record<string, Page>) => {
  const name = (await tv.getByTestId('active-player').textContent()) ?? '';
  const otherName = Object.keys(phones).find((other) => other !== name) ?? '';

  return { name, active: phones[name], otherName, other: phones[otherName] };
};

export const startThree = async (page: Page, party: Party, { deck = 'small' }: { deck?: 'small' | 'big' } = {}) => {
  const { tv, phones } = await setUpTable(party, page, deck === 'big');
  const tomek = await party.openPhone();
  await joinAs(tomek, 'Tomek');
  const all: Record<string, Page> = { ...phones, Tomek: tomek };
  await startGame(tv);
  const name = ((await tv.getByTestId('active-player').textContent()) ?? '').trim();
  const others = Object.keys(all).filter((other) => other !== name);
  const { year } = (await (await page.request.get('/__e2e/turn-card')).json()) as { year: number };
  const startYear = Number(
    await tv.getByTestId('tv-timeline').getByTestId('tv-card').locator('span').nth(1).textContent(),
  );
  const [positionBeforeTheOnlyCard, positionAfterTheOnlyCard] = [0, 1];
  const right = year >= startYear ? positionAfterTheOnlyCard : positionBeforeTheOnlyCard;
  const wrong = right === positionAfterTheOnlyCard ? positionBeforeTheOnlyCard : positionAfterTheOnlyCard;

  return {
    tv,
    name,
    active: all[name],
    thief: all[others[0]],
    thiefName: others[0],
    other: all[others[1]],
    otherName: others[1],
    right,
    wrong,
    same: year === startYear,
  };
};
