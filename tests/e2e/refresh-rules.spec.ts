import { expect, test, type Page, type APIRequestContext } from '@playwright/test';

const origin = { origin: 'http://127.0.0.1:4317' };
const control = (request: APIRequestContext, data: object) =>
  request.post('http://127.0.0.1:4318/_control', { data });
const card = (page: Page, id: string) => page.locator(`.movie-grid [data-movie-id="${id}"]`);
const settled = (page: Page) =>
  expect(page.locator('#main .collection-results')).toHaveAttribute('aria-busy', 'false');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** Counts the reads this file is about. `take` returns them once the page has gone quiet. */
function reads(page: Page) {
  let counts: Record<string, number> = {},
    active = 0,
    last = Date.now();
  const names: Record<string, string> = {
    '/api/library': 'library',
    '/api/library/offline': 'offline',
    '/api/catalogue': 'catalogue',
    '/api/revision': 'revision',
  };
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (!path.startsWith('/api/')) return;
    active++;
    last = Date.now();
    if (request.method() === 'GET' && names[path])
      counts[names[path]] = (counts[names[path]] || 0) + 1;
  });
  const done = () => {
    active--;
    last = Date.now();
  };
  page.on('requestfinished', (r) => new URL(r.url()).pathname.startsWith('/api/') && done());
  page.on('requestfailed', (r) => new URL(r.url()).pathname.startsWith('/api/') && done());
  return async () => {
    // Quiet, from now on, for longer than the pause before lists are read ahead.
    last = Date.now();
    await expect
      .poll(() => active === 0 && Date.now() - last > 1400, { timeout: 10_000 })
      .toBe(true);
    const result = counts;
    counts = {};
    return result;
  };
}
const offlineCopy = (page: Page) =>
  page.evaluate(async () => {
    const store = await import(String('/offline-store.js'));
    const copy = await store.readOfflineLibrary();
    return {
      count: copy?.movies?.length as number | undefined,
      watched: (copy?.movies || []).filter((m: { watchedAt: string | null }) => m.watchedAt)
        .length as number,
      syncedAt: copy?.syncedAt as string | undefined,
    };
  });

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

test('browsing an unchanged library reads only what is new and never repeats the offline copy', async ({
  page,
}) => {
  const take = reads(page);
  await page.goto('/');
  await expect(page.locator('.movie-card')).toHaveCount(25);
  expect(await take(), 'first opening').toEqual({ offline: 1, catalogue: 1 });

  await button(page, 'TBA').click();
  await expect(button(page, 'TBA')).toHaveAttribute('aria-pressed', 'true');
  await settled(page);
  expect(await take(), 'a new filter').toEqual({ library: 1 });

  await button(page, 'All Films').click();
  await expect(page.locator('.movie-card')).toHaveCount(25);
  expect(await take(), 'a recent filter').toEqual({});

  await button(page, 'More Films').click();
  await expect(page.locator('.movie-card')).toHaveCount(27);
  expect(await take(), 'more films').toEqual({ library: 1 });

  await card(page, '3').locator('button').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await take(), 'an unchanged film').toEqual({});

  await page.reload();
  await expect(page.locator('.movie-card').first()).toBeVisible();
  expect((await take()).offline, 'reopening the app').toBeUndefined();
  expect((await offlineCopy(page)).count).toBe(27);
});

test('a change made here reloads the list once and updates the offline copy once', async ({
  page,
}) => {
  await page.clock.install();
  const take = reads(page);
  await page.goto('/');
  await expect(page.locator('.movie-card')).toHaveCount(25);
  await card(page, '3').locator('button').first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await take();
  await dialog
    .getByRole('button', { name: /watched/i })
    .first()
    .click();
  await expect(card(page, '3')).toHaveCount(0);
  // Watched is no longer empty, so it is read ahead once as well.
  expect(await take()).toEqual({ library: 2, offline: 1 });
  expect((await offlineCopy(page)).watched).toBe(1);
  await page.keyboard.press('Escape');
  // The reload already carries the new revision, so the next check has nothing to do.
  await page.clock.fastForward(61_000);
  expect(await take()).toEqual({ revision: 1 });
});

test('changes to films that are not saved refresh Discover and leave the library alone', async ({
  page,
  request,
}) => {
  await page.clock.install();
  const take = reads(page);
  await page.goto('/');
  await expect(page.locator('.movie-card')).toHaveCount(25);
  await take();
  await control(request, { catalogueRevision: 1 });
  await page.clock.fastForward(61_000);
  expect(await take()).toEqual({ revision: 1 });

  await button(page, 'Discover').click();
  await expect(page.getByRole('heading', { name: 'Discover', exact: true })).toBeVisible();
  await settled(page);
  expect(await take(), 'Discover was read ahead a minute ago').toEqual({
    revision: 1,
    catalogue: 1,
  });
  await page.clock.fastForward(61_000);
  expect(await take(), 'an unchanged Discover').toEqual({ revision: 1 });
  await control(request, { catalogueRevision: 2 });
  await page.clock.fastForward(61_000);
  expect(await take(), 'a changed Discover').toEqual({ revision: 1, catalogue: 1 });
});

test('a change made elsewhere reaches the list and the offline copy at the next check', async ({
  page,
}) => {
  await page.clock.install();
  const take = reads(page);
  await page.goto('/');
  await expect(page.locator('.movie-card')).toHaveCount(25);
  await take();
  const change = await page.request.post('/api/library', {
    data: { action: 'watch', ids: ['3'] },
    headers: origin,
  });
  expect(change.ok()).toBe(true);
  await page.clock.fastForward(61_000);
  await expect(card(page, '3')).toHaveCount(0);
  expect(await take(), 'To Watch, then Watched ahead').toEqual({
    revision: 1,
    library: 2,
    offline: 1,
  });
  expect((await offlineCopy(page)).watched).toBe(1);

  // While Discover is open, the library list waits but the offline copy still follows.
  await button(page, 'Discover').click();
  await settled(page);
  await take();
  await page.request.post('/api/library', {
    data: { action: 'watch', ids: ['4'] },
    headers: origin,
  });
  await page.clock.fastForward(61_000);
  expect((await take()).offline).toBe(1);
  expect((await offlineCopy(page)).watched).toBe(2);
});

test('a change that lands while a list is loading is picked up by the next check', async ({
  page,
}) => {
  await page.clock.install();
  const take = reads(page);
  await page.goto('/');
  await expect(page.locator('.movie-card')).toHaveCount(25);
  await take();
  // The answer is read before the change and shown after it.
  await page.route(
    '**/api/library?*',
    async (route) => {
      const response = await route.fetch();
      await page.request.post('/api/library', {
        data: { action: 'watch', ids: ['3'] },
        headers: origin,
      });
      await route.fulfill({ response });
    },
    { times: 1 },
  );
  await page.getByRole('button', { name: 'More Films' }).click();
  await expect(page.locator('.movie-card')).toHaveCount(27);
  await expect(card(page, '3')).toHaveCount(1);
  await take();
  await page.clock.fastForward(61_000);
  await expect(card(page, '3')).toHaveCount(0);
  await expect(page.locator('.movie-card')).toHaveCount(26);
});

test('opening a film reloads the list only when its dates moved or its state is unknown', async ({
  page,
  request,
}) => {
  const take = reads(page);
  await page.goto('/');
  await expect(page.locator('.movie-card')).toHaveCount(25);
  await take();
  await control(request, { keepCache: true, releaseDate: '2098-01-01' });
  await card(page, '2').locator('button').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.locator('.movie-grid .movie-card').first()).toHaveAttribute(
    'data-movie-id',
    '2',
  );
  expect(await take()).toEqual({ library: 1, offline: 1 });
  await page.keyboard.press('Escape');

  // Film 27 is saved but not in the loaded part of the library, so the app asks first.
  await button(page, 'Discover').click();
  await settled(page);
  await page.getByRole('button', { name: 'More Films' }).click();
  await expect(card(page, '27')).toBeVisible();
  await take();
  await card(page, '27').locator('button').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await take()).toEqual({ revision: 1 });
});

test('a failed offline update keeps the last copy and recovers by the next check', async ({
  page,
}) => {
  await page.clock.install();
  const take = reads(page);
  await page.goto('/');
  await expect.poll(async () => (await offlineCopy(page)).count).toBe(27);
  const before = (await offlineCopy(page)).syncedAt!;
  await take();
  await page.route('**/api/library/offline*', (route) => route.abort());
  await page.request.post('/api/library', {
    data: { action: 'watch', ids: ['3'] },
    headers: origin,
  });
  await page.clock.fastForward(61_000);
  await expect(card(page, '3')).toHaveCount(0);
  expect((await take()).offline).toBeGreaterThan(0);
  expect((await offlineCopy(page)).watched).toBe(0);
  await page.unroute('**/api/library/offline*');
  await page.clock.fastForward(61_000);
  await expect.poll(async () => (await offlineCopy(page)).watched).toBe(1);
  // An unchanged copy still says when it was last known to be current.
  const synced = (await offlineCopy(page)).syncedAt!;
  await page.clock.fastForward(61_000);
  await expect.poll(async () => (await offlineCopy(page)).syncedAt! > synced).toBe(true);
  expect(synced > before).toBe(true);
});
