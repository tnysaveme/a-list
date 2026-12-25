import { expect, test, type Page, type APIRequestContext } from '@playwright/test';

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
  await control(request, { reset: true });
  await context.route('**/*', (route) =>
    ['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname)
      ? route.continue()
      : route.abort(),
  );
  await context.addCookies([
    {
      name: 'sb-127-auth-token',
      value: `base64-${encode({ access_token: token, refresh_token: 'fixture-refresh', token_type: 'bearer', expires_at: 4102444800, user })}`,
      url: 'http://127.0.0.1:4317',
    },
  ]);
});

/** Holds or fails one group of code that loads after the page, found by a class name only it has. */
async function intercept(page: Page, group: 'sheets' | 'popovers', failures = 0) {
  const marker = { sheets: 'calendar-dialog', popovers: 'app-header-menu-rule' }[group];
  let release = () => {},
    requests = 0;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/_next/static/chunks/**', async (route) => {
    const response = await route.fetch();
    if (!(await response.text()).includes(marker)) return route.fulfill({ response });
    requests++;
    if (requests <= failures) return route.abort();
    if (!failures) await released;
    await route.fulfill({ response });
  });
  return { release, requests: () => requests };
}
/** Held code also holds the browser's load event, so wait for the page itself. */
async function openLibrary(page: Page) {
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('.movie-card')).toHaveCount(25);
  // The server draws the cards; taps count once React has taken them over.
  await expect
    .poll(() =>
      page
        .locator('.poster-button')
        .first()
        .evaluate((element) => Object.keys(element).some((key) => key.startsWith('__reactProps'))),
    )
    .toBe(true);
}
const goBack = (page: Page) => page.evaluate(() => history.back());
const status = (page: Page) => page.locator('.toast');
const film = (page: Page, name = 'Fixture Film 00') =>
  page.getByRole('button', { name: `View ${name}`, exact: true });
const search = (page: Page) => page.getByRole('combobox', { name: 'Search films' });
const menuButton = (page: Page) => page.getByRole('button', { name: 'Open A-List menu' });

test('a film opened before its code arrives says so, then opens and returns focus', async ({
  page,
}) => {
  const code = await intercept(page, 'sheets');
  await openLibrary(page);
  await expect.poll(code.requests).toBe(1);
  await film(page).focus();
  await page.keyboard.press('Enter');
  await expect(status(page)).toHaveText('Opening…');
  code.release();
  const dialog = page.locator('.movie-dialog');
  await expect(dialog.getByRole('heading', { name: 'Fixture Film 00' })).toBeVisible();
  await expect(status(page)).toHaveCount(0);
  await expect(page.locator('.film-preview')).toHaveCount(0);
  await goBack(page);
  await expect(dialog).toHaveCount(0);
  await expect(film(page)).toBeFocused();
  await expect(page.locator('.movie-card')).toHaveCount(25);
});

test('Back cancels a film that is still waiting for its code', async ({ page }) => {
  const code = await intercept(page, 'sheets');
  await openLibrary(page);
  await film(page).click();
  await expect(status(page)).toHaveText('Opening…');
  await goBack(page);
  await expect(status(page)).toHaveCount(0);
  code.release();
  await expect(page.locator('.movie-card')).toHaveCount(25);
  await page.waitForTimeout(400);
  await expect(page.locator('.movie-dialog')).toHaveCount(0);
  await film(page).click();
  await expect(page.locator('.movie-dialog')).toBeVisible();
});

test('code that fails quietly is fetched again when it is needed', async ({ page }) => {
  const code = await intercept(page, 'sheets', 1);
  await openLibrary(page);
  await expect.poll(code.requests).toBe(1);
  await page.waitForTimeout(300);
  await expect(status(page)).toHaveCount(0);
  await film(page).click();
  await expect(page.locator('.movie-dialog')).toBeVisible();
  expect(code.requests()).toBe(2);
});

test('code that keeps failing offers Try Again, then a reload', async ({ page }) => {
  await intercept(page, 'sheets', 3);
  await openLibrary(page);
  await page.waitForTimeout(300);
  await film(page).click();
  await expect(status(page)).toContainText('This couldn’t open.');
  await page.getByRole('button', { name: 'Try Again', exact: true }).click();
  await page.getByRole('button', { name: 'Reload Page', exact: true }).click();
  await film(page).click();
  await expect(page.locator('.movie-dialog')).toBeVisible();
});

test('typing works before the search panel arrives, and Enter still opens the first film', async ({
  page,
}) => {
  const code = await intercept(page, 'popovers');
  await openLibrary(page);
  await search(page).click();
  await page.keyboard.type('Fixture Film 03');
  await expect(search(page)).toHaveValue('Fixture Film 03');
  await expect(status(page)).toHaveText('Opening…');
  code.release();
  await expect(page.getByRole('row', { name: /Fixture Film 03/ })).toBeVisible();
  await expect(search(page)).toBeFocused();
  await expect(status(page)).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(
    page.locator('.movie-dialog').getByRole('heading', { name: 'Fixture Film 03' }),
  ).toBeVisible();
});

test('search closed before its panel arrives stays closed', async ({ page }) => {
  const code = await intercept(page, 'popovers');
  await openLibrary(page);
  await search(page).click();
  await page.keyboard.press('Escape');
  await expect(search(page)).toHaveAttribute('aria-expanded', 'false');
  code.release();
  await menuButton(page).click();
  await expect(page.getByRole('menuitem', { name: 'How A-List Works' })).toBeVisible();
  await expect(page.locator('.app-search-panel')).toHaveCount(0);
});

for (const input of ['pointer', 'keyboard'] as const)
  test(`the menu opened early by ${input} appears when its code arrives`, async ({ page }) => {
    const code = await intercept(page, 'popovers');
    await openLibrary(page);
    if (input === 'pointer') await menuButton(page).click();
    else {
      await menuButton(page).focus();
      await page.keyboard.press('Enter');
    }
    await expect(menuButton(page)).toHaveAttribute('aria-expanded', 'true');
    code.release();
    const item = page.getByRole('menuitem', { name: 'How A-List Works' });
    await expect(item).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(item).toHaveCount(0);
    await expect(menuButton(page)).toBeFocused();
    await expect(menuButton(page)).toHaveAttribute('aria-expanded', 'false');
  });

test('late code never replaces a poster, and a resting pointer still gets its preview', async ({
  page,
}) => {
  const code = await intercept(page, 'popovers');
  await openLibrary(page);
  await page.waitForTimeout(300);
  const poster = await film(page).elementHandle();
  await film(page).hover();
  code.release();
  await expect(page.locator('.film-preview')).toContainText('Fixture Film 00');
  expect(await poster!.evaluate((element) => element.isConnected)).toBe(true);
});
