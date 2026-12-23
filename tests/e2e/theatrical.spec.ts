import { expect, test } from '@playwright/test';
import { fullDate } from '../../lib/date-format';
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
  await expect(card('2')).toContainText(`Home date TBA · Est. ${status(upcoming).estimate}`);
  await expect(card('3')).toContainText(status(overdue).label);
  await expect(card('3')).toContainText('Home date TBA');
  await expect(card('3')).not.toContainText('Est.');
  await expect(card('4')).toHaveText('TBA');
  // Cinema dates carry no home-release marker.
  await expect(page.locator('.movie-grid .release-line .release-confidence')).toHaveCount(0);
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
