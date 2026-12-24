import type { Page } from '@playwright/test';

import type { Clock } from '../src/server/game/state';
import { MIN_TARGET } from '../src/shared/game';
import { positionsOf } from '../src/shared/positions';
import { expect, knowTitle, type Party, startGame, askStep, answerStep } from './support';
import { joinAs } from './table';

/** Fixes the deck, the turn order and the start cards. */
export const PARTY_SEED = 1;
export const TARGET = MIN_TARGET;
/** The browser's own retry opens the stream of a phone that lost Wi-Fi. */
export const RECONNECT = { timeout: 15_000 };

export type Card = { title: string; artist: string; year: number; spotifyId: string };
type TurnInfo = Card & { cover: string; order: string[]; timelines: Card[]; clock: Clock | null };

export const turnInfo = async (page: Page): Promise<TurnInfo> =>
  (await (await page.request.get('/__e2e/turn-card')).json()) as TurnInfo;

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
    if (!res.url().includes('/api/') || !res.headers()['content-type']?.includes('json')) {
      return;
    }

    void res.text().then(
      (text) => received.push(text),
      () => undefined,
    );
  });

  return received;
};

/** The artist and the year count only when no shown card has them: a start card may show the same one. */
export const expectHidden = (
  card: Card,
  cover: string,
  shown: readonly Card[],
  received: Record<string, string[]>,
): void => {
  const secrets = [card.title, card.spotifyId, cover];

  if (!shown.some(({ artist }) => artist === card.artist)) {
    secrets.push(card.artist);
  }

  if (!shown.some(({ year }) => year === card.year)) {
    secrets.push(`"year":${card.year}`);
  }

  Object.entries(received).forEach(([who, list]) => {
    const text = list.join('\n');
    secrets.forEach((secret) => {
      const receivedSecretFlag = text.includes(secret) || text.includes(JSON.stringify(secret).slice(1, -1));
      expect(receivedSecretFlag, `${who} got "${secret}" before the reveal`).toBe(false);
    });
  });
};

/** A card of the same year fits on either side. Between two cards of the same year there is no Position. */
export const positionsFor = async (phone: Page, year: number): Promise<{ right: number[]; wrong: number[] }> => {
  await expect(phone.getByTestId('selection-timeline')).toBeVisible();
  const years = (
    await phone
      .locator('[data-testid="selection-timeline"] [data-testid="phone-card"] > span:first-child')
      .allTextContents()
  ).map(Number);
  const right: number[] = [];
  const wrong: number[] = [];

  for (const position of positionsOf(years.map((shown) => ({ year: shown })))) {
    const fits =
      (position === 0 || years[position - 1] <= year) && (position === years.length || year <= years[position]);
    (fits ? right : wrong).push(position);
  }

  return { right, wrong };
};

/** A title screen or a question that is open already (the server kept the position, e.g. after an undo) is used as it is. */
export const prepare = async (
  phone: Page,
  position: number,
  answer?: Pick<Card, 'title' | 'artist'>,
): Promise<void> => {
  if (!(await answerStep(phone).isVisible())) {
    if (!(await askStep(phone).isVisible())) {
      await phone.getByTestId(`position-${position}`).click();
      await phone.getByTestId('confirm-selection').click();
    }

    await knowTitle(phone);
  }

  if (!answer) {
    return;
  }

  await phone.getByTestId('answer-title').fill(answer.title);
  await phone.getByTestId('answer-artist').fill(answer.artist);
};

export const giveAnswer = async (phone: Page): Promise<void> => {
  await phone.getByTestId('give-answer').click();
  await expect(phone.getByTestId('give-answer')).toBeHidden();
};

/** The server cuts the stream of the phone and the others, which come back by themselves. */
export const loseWifi = async (party: Party, phone: Page): Promise<void> => {
  await phone.context().setOffline(true);
  await party.dropStreams();
};

export const openParty = async (party: Party, page: Page) => {
  const received: Record<string, string[]> = {};
  const tv = await party.openTv();
  received.tv = await record(tv);
  await tv.reload();
  const phones: Record<string, Page> = { Kasia: page, Ola: await party.openPhone(), Tomek: await party.openPhone() };

  for (const [name, phone] of Object.entries(phones)) {
    received[name] = await record(phone);
  }

  await phones.Ola.reload();
  await phones.Tomek.reload();

  const joinUrl = (await tv.getByTestId('join-url').textContent()) ?? '';
  await expect(tv.getByTestId('join-qr')).toBeVisible();

  for (const [name, phone] of Object.entries(phones)) {
    await phone.goto(joinUrl);
    await joinAs(phone, name);
  }

  await expect(tv.getByTestId('player-count')).toContainText('3 gracze');
  await tv.getByTestId('spotify-connect').click();
  await expect(tv.getByTestId('spotify-state')).toHaveText('Spotify');
  const picked = tv.waitForResponse((res) => res.url().endsWith('/api/host/music/speaker'));
  await tv.getByTestId('speaker').selectOption({ label: 'Sonos Salon' });
  await picked;
  await tv.getByTestId('collection-fx-mixed').click();
  await tv.getByTestId('collection-fx-sunny').click();
  await expect(tv.getByTestId('collections-summary')).toHaveText('3 kolekcje · 13 piosenek');
  await tv.getByTestId('settings-open').click();
  const saved = tv.waitForResponse((res) => res.url().endsWith('/api/host/game/target'));
  await tv.getByTestId('lobby-settings').getByTestId('target').fill(String(TARGET));
  await saved;
  await tv.getByTestId('settings-close').click();
  await expect(tv.getByTestId('target-summary')).toHaveText(`Gramy do ${TARGET} kart`);
  await startGame(tv);
  await expect(tv.getByTestId('tv-game')).toBeVisible();

  const start = await turnInfo(page);
  const shown: Card[] = [...start.timelines];

  return {
    tv,
    phones,
    received,
    shown,
    order: start.order,
    checkHidden: async (): Promise<void> => {
      const info = await turnInfo(page);
      expectHidden(info, info.cover, [...shown, ...info.timelines], received);
    },
    waitFor: async (name: string): Promise<Page> => {
      await expect(phones[name].getByTestId('my-turn')).toBeVisible();
      await expect(tv.getByTestId('active-player')).toHaveText(name);

      return phones[name];
    },
    next: async (card: Card): Promise<void> => {
      shown.push(card);
      await tv.getByTestId('next-turn').click();
      await expect(tv.getByTestId('reveal')).toBeHidden();
    },
    skipTurn: async (card: Card): Promise<void> => {
      const name = ((await tv.getByTestId('active-player').textContent()) ?? '').trim();
      await expect(tv.getByTestId('selection-countdown')).toContainText('Wybiera miejsce');
      await expect(phones[name].getByTestId('my-turn')).toContainText('Gdzie pasuje piosenka?');
      await party.endClock();
      await expect(tv.getByTestId('reveal')).toHaveAttribute('data-outcome', 'timeout');
      await expect(phones[name].getByTestId('phone-result')).toContainText('Czas minął');
      shown.push(card);
      await tv.getByTestId('next-turn').click();
      await expect(tv.getByTestId('reveal')).toBeHidden();
    },
  };
};
