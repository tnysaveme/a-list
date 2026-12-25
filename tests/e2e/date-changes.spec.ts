import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const control = (request: APIRequestContext, data: object) =>
  request.post('http://127.0.0.1:4318/_control', { data });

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

const listed = (date: string) => ({ date, confidence: 'listed' });
const rumored = (date: string) => ({ date, confidence: 'rumored' });
const change = (previous: object | null, current: object | null, extra: object = {}) => ({
  kind: 'Digital',
  platform: null,
  previous,
  current,
  ...extra,
});
const first = '2026-12-20T10:00:00.000000Z';
const films = [
  { id: '1', changes: [change(listed('2099-12-30'), listed('2099-12-25'))] },
  {
    id: '2',
    changes: [change(null, rumored('2099-01-29'), { kind: 'Subscription', platform: 'HBO Max' })],
  },
  { id: '3', changes: [change(rumored('2099-01-08'), listed('2099-01-08'))] },
  { id: '4', changes: [change(listed('2099-01-08'), null)] },
];
const summary = (page: Page) => page.locator('#main .date-changes');
const rows = (page: Page) => summary(page).locator('.date-change');
const dismiss = (page: Page) =>
  summary(page).getByRole('button', { name: 'Dismiss date changes' }).click();

test('changed dates arrive with the page, open their films and stay dismissed', async ({
  page,
  request,
}) => {
  await control(request, { dateChanges: { through: first, films } });
  const html = await (await page.goto('/'))!.text();
  expect(html).toContain('Dates Changed');
  await expect(summary(page).getByRole('heading')).toHaveText('Dates Changed');
  await expect(summary(page)).toContainText('4 films');
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).nth(0)).toContainText(/Dec 30, 2099 moved to Dec 25, 2099\s*Rent or buy/);
  await expect(rows(page).nth(1)).toContainText(/Now dated Jan 29, 2099\s*HBO Max\s*Unconfirmed/);
  await expect(rows(page).nth(2)).toContainText('Jan 8, 2099, now confirmed');
  await summary(page).getByRole('button', { name: 'Show all 4 films' }).click();
  await expect(rows(page).nth(3)).toContainText('Was Jan 8, 2099, now withdrawn');

  await rows(page).first().click();
  await expect(page.getByRole('dialog')).toContainText('Fixture Film 00');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const sent = page.waitForRequest('**/api/date-changes');
  await dismiss(page);
  expect((await sent).postDataJSON()).toEqual({ through: first });
  await expect(summary(page)).toHaveCount(0);
  await expect(page.locator('.library-sections [aria-pressed="true"]')).toBeFocused();
  // Lists remembered from before, and the main screen opened again, do not bring it back.
  await page.getByRole('button', { name: 'Discover', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Discover', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^my library/i }).click();
  await expect(page.locator('#main .week-summary')).toBeVisible();
  await expect(summary(page)).toHaveCount(0);
  await page.reload();
  await expect(page.locator('#main .week-summary')).toBeVisible();
  await expect(summary(page)).toHaveCount(0);

  // A later change does.
  await control(request, {
    dateChanges: { through: '2026-12-21T10:00:00.000000Z', films: films.slice(0, 1) },
  });
  await page.reload();
  await expect(summary(page)).toContainText('1 film');
});

test('a library remembered across Privacy never shows a dismissed summary', async ({
  page,
  request,
}) => {
  await control(request, { dateChanges: { through: first, films } });
  await page.goto('/');
  await dismiss(page);
  await expect(summary(page)).toHaveCount(0);
  await page.evaluate(() => {
    const seen = window as unknown as { returned: boolean };
    seen.returned = false;
    new MutationObserver(() => {
      if (document.querySelector('.date-changes')) seen.returned = true;
    }).observe(document, { childList: true, subtree: true });
  });
  await page.getByRole('button', { name: 'Open A-List menu' }).click();
  await page.getByRole('menuitem', { name: /Privacy/ }).click();
  await expect(page.getByRole('heading', { name: 'Your Data' })).toBeVisible();
  await page.goBack();
  await expect(page.locator('#main .movie-card')).toHaveCount(25);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as unknown as { returned: boolean }).returned)).toBe(
    false,
  );
});

test('a dismissal that fails brings the summary back with the reason', async ({
  page,
  request,
}) => {
  await control(request, { dateChanges: { through: first, films }, dismissUnavailable: true });
  await page.goto('/');
  await dismiss(page);
  await expect(page.getByText('A-List could not complete this request.')).toBeVisible();
  await expect(rows(page)).toHaveCount(3);
  await control(request, { dismissUnavailable: false });
  await dismiss(page);
  await expect(summary(page)).toHaveCount(0);
});

test('a film leaves the summary with its shelf, and changes that arrive wait their turn', async ({
  page,
  request,
}) => {
  await control(request, { dateChanges: { through: first, films: films.slice(0, 1) } });
  await page.clock.install();
  await page.goto('/');
  await expect(rows(page)).toHaveCount(1);
  const grid = () =>
    page.locator('#main .movie-grid').evaluate((node) => node.getBoundingClientRect().top);
  const before = await grid();
  await control(request, {
    revision: 5,
    dateChanges: { through: '2026-12-21T10:00:00.000000Z', films: films.slice(0, 2) },
  });
  const reread = page.waitForResponse('**/api/library?**');
  await page.clock.fastForward(61_000);
  await reread;
  await expect(rows(page)).toHaveCount(1);
  expect(Math.abs((await grid()) - before)).toBeLessThan(1);
  // Leaving the section and coming back shows it.
  await page.getByRole('button', { name: 'Discover', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Discover', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^my library/i }).click();
  await expect(rows(page)).toHaveCount(2);
  const card = page.locator('#main [data-movie-id="1"]');
  await card.hover();
  await card.getByRole('button', { name: /remove/i }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText('Fixture Film 01');
});

for (const colorScheme of ['light', 'dark'] as const)
  test(`the summary fits every width in ${colorScheme}`, async ({ page, request }) => {
    await page.emulateMedia({ colorScheme });
    await control(request, {
      dateChanges: { through: first, films },
      movieMetadata: { 2: { title: 'A Considerably Longer Film Title Than Anyone Expected Here' } },
    });
    for (const width of [320, 375, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      await expect(rows(page)).toHaveCount(3);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      ).toBeLessThanOrEqual(0);
      for (const button of await summary(page).getByRole('button').all()) {
        const box = (await button.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
      await page.screenshot({ path: `outputs/review/date-changes-${colorScheme}-${width}.png` });
    }
  });
