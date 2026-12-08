import { expect, test } from './support';

test('the host checks the original years, then fixes an unsure one by hand', async ({ party }) => {
  const host = await party.openHost();
  const years = host.getByTestId('years');
  // The fixture editions have one track without a printed year
  await expect(host.getByTestId('years-progress')).toHaveText('0 z 1 sprawdzonych, 0 niepewnych');
  await expect(host.getByTestId('unsure-list')).toHaveCount(0);

  await host.getByTestId('years-check').click();
  await expect(host.getByTestId('years-check')).toBeDisabled();
  await expect(host.getByTestId('years-progress')).toHaveText('1 z 1 sprawdzona, 1 niepewny');
  await expect(host.getByTestId('years-check')).toBeEnabled();
  await expect(host.getByTestId('unsure-title')).toHaveText('Niepewne lata (1)');
  // The list names real songs, so it is closed until the host opens it
  await expect(host.getByTestId('unsure-list')).toHaveCount(0);
  await host.getByRole('button', { name: 'Pokaż niepewne lata' }).click();
  const row = years.getByTestId('unsure-BBBBBBBBBBBBBBBBBBBBB1');
  await expect(row).toContainText('Kombi');
  await expect(row).toContainText('CSV 1984');
  await expect(row).toContainText('brak dopasowania w MusicBrainz');

  const save = row.getByRole('button', { name: 'Zapisz' });
  await expect(save).toBeDisabled();
  await row.getByRole('spinbutton').fill('1983');
  await save.click();
  await expect(host.getByTestId('unsure-list')).toHaveCount(0);
  await expect(host.getByTestId('years-progress')).toHaveText('1 z 1 sprawdzona, 0 niepewnych');

  // The fix is saved: a reload shows it
  await host.reload();
  await expect(host.getByTestId('years-progress')).toHaveText('1 z 1 sprawdzona, 0 niepewnych');
});

test('a phone never gets the years API', async ({ page, party }) => {
  await party.openHost();
  await page.goto('/');
  expect((await page.request.get('/api/host/years')).status()).toBe(403);
});
