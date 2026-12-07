import { expect, test } from './support';
import { activePhones, collectAnswers, FIXTURE_TRACK_IDS, joinAs, receivedBy, setUpTable } from './table';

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
