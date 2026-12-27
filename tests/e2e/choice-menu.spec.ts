import { expect, test } from '@playwright/test';
import { choice, choose } from './choices';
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
      value: `base64-${encode({ access_token: token, refresh_token: 'fixture-refresh', token_type: 'bearer', expires_at: 4102444800, user })}`,
      url: 'http://127.0.0.1:4317',
    },
  ]);
});
const menu = '.choice-menu';

test('filter and sort open a menu in the site’s style that shows the current choice', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await expect(page.locator('#main select')).toHaveCount(0);
  await choice(page, 'Sort Films').click();
  const items = page.getByRole('menuitemradio');
  await expect(items).toHaveText([
    'Release Date',
    'Title A–Z',
    'Theatrical Date',
    'Recently Added',
  ]);
  await expect(page.getByRole('menuitemradio', { checked: true })).toHaveText('Release Date');
  for (const item of await items.all())
    await expect.poll(async () => (await item.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const box = (await page.locator(menu).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(375);
  await items.filter({ hasText: 'Title A–Z' }).click();
  await expect(page.locator(menu)).toHaveCount(0);
  await expect(page).toHaveURL(/sort=title/);
  await expect(choice(page, 'Sort Films')).toHaveAccessibleName('Sort Films: Title A–Z');
  await choose(page, 'Filter Films', 'Coming Soon');
  await expect(page).toHaveURL(/filter=soon/);
});

test('a tap outside only closes the menu', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1100 });
  await page.goto('/');
  const poster = page.getByRole('button', { name: 'View Fixture Film 00', exact: true });
  const box = (await poster.boundingBox())!;
  await choice(page, 'Sort Films').click();
  await expect(page.locator(menu)).toHaveAttribute('data-state', 'open');
  await page.mouse.click(box.x + 20, box.y + box.height - 20);
  await expect(page.locator(menu)).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(choice(page, 'Sort Films')).toHaveAttribute('aria-expanded', 'false');
  await poster.click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('the keyboard starts from the current choice and returns to the control', async ({ page }) => {
  await page.goto('/');
  const sort = choice(page, 'Sort Films');
  await choose(page, 'Sort Films', 'Title A–Z');
  await expect(page.locator(menu)).toHaveCount(0);
  await sort.focus();
  await page.keyboard.press('ArrowDown');
  const item = (name: string) => page.getByRole('menuitemradio', { name, exact: true });
  await expect(item('Title A–Z')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(item('Theatrical Date')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator(menu)).toHaveCount(0);
  await expect(sort).toBeFocused();
  await expect(sort).toContainText('Title A–Z');
  await page.keyboard.press('Enter');
  await expect(item('Title A–Z')).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(item('Release Date')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(sort).toContainText('Release Date');
  await expect(sort).toBeFocused();
});

test('the menu closes when its control scrolls away or gives way to tabs', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await expect(page.locator('.movie-card')).toHaveCount(25);
  await choice(page, 'Filter Films').click();
  await expect(page.locator(menu)).toBeVisible();
  await page.setViewportSize({ width: 768, height: 812 });
  await expect(page.locator(menu)).toHaveCount(0);
  await choice(page, 'Sort Films').click();
  await expect(page.locator(menu)).toBeVisible();
  await page.evaluate(() => scrollTo(0, 2000));
  await expect(page.locator(menu)).toHaveCount(0);
});
