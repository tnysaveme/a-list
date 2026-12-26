import { expect, test } from '@playwright/test';
import { fullDate, shortDateInYear } from '../../lib/date-format';
import { releaseDay } from '../../lib/release-day';
import { theatricalStatus } from '../../lib/theatrical';
import type { Movie } from '../../lib/model';

const user = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'fixture@example.invalid',
  aud: 'authenticated',
  role: 'authenticated',
  app_metadata: { provider: 'email' },
  user_metadata: {},
};
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: user.id, aud: 'authenticated', exp: 4102444800, iat: 1792972800, role: 'authenticated' })}.fixture-signature`;
test.beforeEach(async ({ context, request }) => {
  await request.post('http://127.0.0.1:4318/_control', { data: { reset: true } });
  await context.route('**/*', (route) =>
    ['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname)
      ? route.continue()
      : route.abort(),
  );
  await context.addCookies([
    {
      name: 'sb-127-auth-token',
      value:
        'base64-' +
        encode({
          access_token: token,
          refresh_token: 'fixture-refresh',
          token_type: 'bearer',
          expires_at: 4102444800,
          user,
        }),
      url: 'http://127.0.0.1:4317',
    },
  ]);
});

const day = (offset: number) => {
  const date = new Date(`${releaseDay()}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
};
const status = (theatrical: string) =>
  theatricalStatus({ theatrical, releases: [] } as unknown as Movie, releaseDay())!;

test('films without a home date show their cinema date and a labelled estimate, and stay TBA', async ({
  page,
  request,
}) => {
  const upcoming = day(5),
    overdue = day(-50);
  await request.post('http://127.0.0.1:4318/_control', {
    data: {
      movieMetadata: { '2': { theatrical: upcoming }, '3': { theatrical: overdue } },
      movieReleases: { '2': [], '3': [], '4': [] },
    },
  });
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto('/');
  await page.getByRole('combobox', { name: 'Filter Films' }).selectOption('unknown');
  const card = (id: string) => page.locator(`.movie-grid [data-movie-id="${id}"] .release-line`);
  await expect(page.locator('.movie-grid [data-movie-id]')).toHaveCount(3);
  await expect(card('2')).toContainText(status(upcoming).label);
  await expect(card('2')).toContainText(`TBA · Est ${status(upcoming).estimate}`);
  await expect(card('3')).toContainText(status(overdue).label);
  await expect(card('3')).toContainText('TBA');
  await expect(card('3')).not.toContainText('Est');
  await expect(card('4')).toHaveText('TBA');
  // Cinema dates never read as a home release.
  await expect(page.locator('.movie-grid .release-line .release-date')).toHaveCount(0);
  await expect(page.locator('.movie-grid .release-line time')).toHaveCount(0);

  await page.getByRole('button', { name: 'Open details for Fixture Film 01' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('.film-availability')).toHaveText('TBA');
  await expect(dialog.locator('.film-theatrical')).toContainText(fullDate(upcoming));
  await expect(dialog.locator('.film-no-release')).toContainText(
    `TBA · Our Estimate: ${status(upcoming).estimate}`,
  );
  await expect(dialog.locator('.film-no-release')).toContainText('This is a guess');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Open details for Fixture Film 02' }).click();
  await expect(dialog.locator('.film-no-release')).toContainText('taking longer');
  await expect(dialog.locator('.film-no-release')).not.toContainText('Estimate');
  await page.keyboard.press('Escape');

  const { feedPath } = (await (
    await page.request.post('/api/init', {
      data: {},
      headers: { origin: 'http://127.0.0.1:4317' },
    })
  ).json()) as { feedPath: string };
  const feed = await (await page.request.get(feedPath)).text();
  expect(feed).toContain('Fixture Film 04');
  expect(feed).not.toContain('Fixture Film 01');
  expect(feed).not.toContain('Fixture Film 02');
});

test('cards say when a film can be watched, and leave the rest to list rows and previews', async ({
  page,
  request,
}) => {
  const release = (kind: string, offset: number, more: object = {}) => ({
    kind,
    date: day(offset),
    confidence: 'listed',
    source: 'https://example.invalid/release',
    sourceName: 'Fixture',
    ...more,
  });
  await request.post('http://127.0.0.1:4318/_control', {
    data: {
      libraryIds: ['1', '2', '3', '4'],
      movieReleases: {
        '1': [release('Digital', -30), release('Subscription', 20, { platform: 'Netflix' })],
        '2': [release('Digital', -5), release('Subscription', -40, { platform: 'Hulu' })],
        '3': [release('PVOD', 3)],
        '4': [release('Digital', 5, { confidence: 'rumored' })],
      },
    },
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  const short = (offset: number) => shortDateInYear(day(offset), releaseDay());
  const main = page.locator('#main');
  const card = (id: string) => main.locator(`[data-movie-id="${id}"] .movie-meta`);
  const text = async (id: string) => (await card(id).innerText()).split(/\s*\n\s*/).join(' | ');
  await expect(card('1')).toBeVisible();
  expect(await text('1')).toBe('Available now');
  expect(await text('2')).toBe('Available now');
  await expect(card('3')).toContainText(short(3));
  await expect(card('3')).toContainText('in 3 days');
  await expect(card('4')).toContainText('Unconfirmed');
  await expect(card('4')).not.toContainText('in 5 days');
  for (const id of ['1', '2', '3', '4'])
    await expect(card(id)).not.toContainText(/Digital|PVOD|rent|Coming Soon/i);
  // Neither does This Week, which holds the premium rental, nor search.
  await expect(main.locator('.week-release')).toHaveCount(2);
  await expect(main).not.toContainText(/rent or buy|rental|PVOD/i);
  await page.getByRole('combobox', { name: 'Search films' }).fill('Fixture Film 02');
  const result = page.locator('.search-result').first();
  await expect(result).toContainText('Coming Soon');
  await expect(result).not.toContainText(/rent|purchase|PVOD/i);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'View Fixture Film 01', exact: true }).hover();
  await expect(page.locator('.film-preview-release')).toContainText(`Hulu · Since ${short(-40)}`);
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'List View', exact: true }).click();
  await expect(card('2').locator('.movie-year')).toBeVisible();
  await expect(card('2')).toContainText(`Hulu · since ${short(-40)}`);
  await expect(card('1').locator('.release-kind')).toHaveText([
    `Since ${short(-30)}`,
    `Netflix ${short(20)}`,
  ]);

  await page.getByRole('button', { name: 'Grid View', exact: true }).click();
  await expect(card('2').locator('.movie-year')).toBeHidden();
  await page.getByRole('button', { name: 'Discover', exact: true }).click();
  await expect(main.locator('.movie-card .movie-year').first()).toBeVisible();
});
