import { expect, test, type Locator, type Page } from '@playwright/test';

const origin = { origin: 'http://127.0.0.1:4317' };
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

const field = (page: Page) => page.getByRole('combobox', { name: 'Search films' });
const row = (page: Page, title: string) =>
  page.getByRole('grid', { name: 'Film results' }).getByRole('row', { name: title });
const icon = (result: Locator) => result.locator('.membership-icon');
const library = (page: Page) =>
  page.getByRole('navigation', { name: 'Your collection' }).getByRole('button').first();
const act = (page: Page, action: string, ids: string[]) =>
  page.request.post('/api/library', { data: { action, ids }, headers: origin });
async function saved(page: Page, id: string) {
  const body = (await (await page.request.get(`/api/library/membership?ids=${id}`)).json()) as {
    membership: Record<string, boolean>;
    downloaded: Record<string, string | null>;
  };
  return { saved: body.membership[id], downloaded: body.downloaded[id] };
}
/** Holds writes until released, and records the films in each one. */
async function holdWrites(page: Page) {
  const writes: { action: string; ids: string[] }[] = [];
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/library', async (route) => {
    writes.push(route.request().postDataJSON());
    await gate;
    await route.continue();
  });
  return { writes, release };
}

test('saving from search shows at once, keeps the panel, query and focus, and never opens details', async ({
  page,
}) => {
  await page.goto('/');
  await expect(library(page)).toHaveText(/27/);
  await field(page).fill('Fixture Film 29');
  const result = row(page, 'Fixture Film 29');
  const { writes, release } = await holdWrites(page);
  try {
    await result.getByRole('button', { name: 'Save Fixture Film 29' }).click();
    await expect(icon(result)).toHaveAttribute('data-membership', 'saved');
    await expect(result.getByRole('button')).toHaveAccessibleName('Saving Fixture Film 29…');
    await expect(library(page)).toHaveText(/28/);
    // A second tap while it saves changes nothing.
    await result.getByRole('button').click({ force: true });
  } finally {
    release();
  }
  await expect(result.getByRole('button')).toHaveAccessibleName(
    'Remove Fixture Film 29 from your library',
  );
  await expect(page.getByText('Fixture Film 29 saved to your library')).toBeAttached();
  await expect(library(page)).toHaveText(/28/);
  expect(writes).toHaveLength(1);
  expect((await saved(page, '30')).saved).toBe(true);
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveValue('Fixture Film 29');
  // The query is selected, so typing starts the next search.
  await page.keyboard.type('Fixture Film 28');
  await expect(field(page)).toHaveValue('Fixture Film 28');
  await expect(row(page, 'Fixture Film 28')).toBeVisible();
});

test('several quick saves run in order and no result changes place', async ({ page }) => {
  await page.goto('/');
  await field(page).fill('Fixture Film 2');
  await expect(page.locator('.search-results')).toHaveAttribute('aria-busy', 'false');
  const titles = () => page.locator('[data-search-result] strong').allTextContents();
  await expect(row(page, 'Fixture Film 27')).toBeVisible();
  const before = await titles();
  const { writes, release } = await holdWrites(page);
  try {
    for (const film of ['29', '28', '27'])
      await page.getByRole('button', { name: `Save Fixture Film ${film}`, exact: true }).click();
    for (const film of ['29', '28', '27'])
      await expect(icon(row(page, `Fixture Film ${film}`))).toHaveAttribute(
        'data-membership',
        'saved',
      );
    await expect(library(page)).toHaveText(/30/);
    expect(await titles()).toEqual(before);
  } finally {
    release();
  }
  await expect(
    page.getByRole('button', { name: 'Remove Fixture Film 27 from your library' }),
  ).toBeVisible();
  expect(writes.map((write) => write.ids)).toEqual([['30'], ['29'], ['28']]);
  await expect(library(page)).toHaveText(/30/);
  expect(await titles()).toEqual(before);
});

test('the keyboard reaches the save button and has a shortcut, while Enter still opens details', async ({
  page,
}) => {
  await page.goto('/');
  const search = field(page);
  await search.fill('Fixture Film 2');
  await expect(row(page, 'Fixture Film 28')).toBeVisible();
  await expect(page.locator('.search-results')).toHaveAttribute('aria-busy', 'false');
  const described = () =>
    page.evaluate(() => {
      const id = document.getElementById('film-search')!.getAttribute('aria-activedescendant');
      const node = id && document.getElementById(id);
      return node
        ? node.getAttribute('aria-label') || node.querySelector('strong')?.textContent
        : null;
    });
  // Without a highlighted film the arrows only move the caret.
  await search.press('ArrowLeft');
  expect(await described()).toBeNull();
  await search.press('End');
  while (!/Film 28/.test((await described()) || '')) await search.press('ArrowDown');
  await search.press('ArrowRight');
  await expect.poll(described).toBe('Save Fixture Film 28');
  await search.press('Enter');
  await expect.poll(described).toBe('Remove Fixture Film 28 from your library');
  await expect(search).toBeFocused();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await search.press('ArrowLeft');
  await expect.poll(described).toBe('Fixture Film 28');

  await search.fill('Fixture Film 29');
  await expect(page.locator('[data-search-result]')).toHaveCount(1);
  await search.press('Control+Enter');
  await expect(row(page, 'Fixture Film 29').getByRole('button')).toHaveAccessibleName(
    'Remove Fixture Film 29 from your library',
  );
  await search.press('Enter');
  await expect(page.getByRole('heading', { name: 'Fixture Film 29', exact: true })).toBeVisible();
});

test('a failed save returns to unsaved with a reason and leaves the results open', async ({
  page,
}) => {
  await page.goto('/');
  await field(page).fill('Fixture Film 29');
  const result = row(page, 'Fixture Film 29');
  await page.route('**/api/library/membership?*', (route) =>
    route.fulfill({ status: 503, json: { error: 'Fixture membership unavailable' } }),
  );
  await result.getByRole('button', { name: 'Save Fixture Film 29' }).click();
  await expect(page.locator('.toast.error')).toBeVisible();
  await expect(icon(result)).toHaveAttribute('data-membership', 'unsaved');
  await expect(result.getByRole('button')).toHaveAccessibleName('Save Fixture Film 29');
  await expect(library(page)).toHaveText(/27/);
  await page.getByRole('button', { name: 'Dismiss message' }).click();
  await expect(result).toBeVisible();
  expect((await saved(page, '30')).saved).toBe(false);
});

test('removing from search offers Undo that restores a film no loaded list holds', async ({
  page,
}) => {
  await act(page, 'add', ['30']);
  await act(page, 'download', ['30']);
  const { downloaded } = await saved(page, '30');
  expect(downloaded).toBeTruthy();
  await page.goto('/');
  await field(page).fill('Fixture Film 29');
  const result = row(page, 'Fixture Film 29');
  await expect(result).toContainText('Downloaded · saved to your library');
  await result.getByRole('button', { name: 'Remove Fixture Film 29 from your library' }).click();
  await expect(icon(result)).toHaveAttribute('data-membership', 'unsaved');
  await expect(library(page)).toHaveText(/27/);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(icon(result)).toHaveAttribute('data-membership', 'saved');
  await expect(result).toContainText('Downloaded · saved to your library');
  await expect(library(page)).toHaveText(/28/);
  expect(await saved(page, '30')).toEqual({ saved: true, downloaded });
});

for (const width of [320, 375, 768])
  test(`search save buttons fit and work by touch at ${width}px`, async ({ browser }, info) => {
    const context = await browser.newContext({
      baseURL: 'http://127.0.0.1:4317',
      viewport: { width, height: 740 },
      hasTouch: true,
      isMobile: true,
      storageState: undefined,
    });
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
    try {
      const page = await context.newPage();
      await page.goto('/');
      await field(page).fill('Fixture Film 2');
      const result = row(page, 'Fixture Film 29');
      const button = result.getByRole('button', { name: 'Save Fixture Film 29' });
      await button.scrollIntoViewIfNeeded();
      const box = (await button.boundingBox())!,
        bounds = (await result.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x + box.width).toBeLessThanOrEqual(bounds.x + bounds.width);
      await button.tap();
      await expect(icon(result)).toHaveAttribute('data-membership', 'saved');
      await expect(page.locator('dialog[open]')).toHaveCount(0);
      await expect(result).toBeVisible();
      await page.screenshot({ path: info.outputPath(`search-${width}.png`) });
      await page.addStyleTag({ content: 'html { font-size: 200%; }' });
      await button.or(result.getByRole('button')).first().scrollIntoViewIfNeeded();
      expect(
        await page
          .locator('.search-results')
          .evaluate((node) => node.scrollWidth <= node.clientWidth),
      ).toBe(true);
      await result.locator('strong').tap();
      await expect(page.locator('dialog[open]')).toHaveCount(1);
    } finally {
      await context.close();
    }
  });

test('results and messages stay above an on-screen keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto('/');
  await field(page).fill('Fixture Film');
  await expect(row(page, 'Fixture Film 00')).toBeVisible();
  // Phones shrink only the visual viewport when the keyboard opens.
  await page.evaluate(() => {
    Object.defineProperty(window.visualViewport, 'height', { get: () => 420 });
    window.visualViewport!.dispatchEvent(new Event('resize'));
  });
  const bottom = async (selector: string) => {
    const box = await page.locator(selector).boundingBox();
    return box ? box.y + box.height : Infinity;
  };
  await expect.poll(() => bottom('.app-search-panel')).toBeLessThanOrEqual(420);
  await row(page, 'Fixture Film 00').getByRole('button').click();
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeVisible();
  await expect.poll(() => bottom('.toast')).toBeLessThanOrEqual(420);
  await field(page).press('Escape');
  await expect.poll(() => bottom('.toast')).toBeGreaterThan(420);
});

test('films A-List already holds appear while outside sources are still being searched', async ({
  page,
}) => {
  await page.goto('/');
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/search?*', async (route) => {
    await gate;
    const response = await route.fetch();
    const { movies } = await response.json();
    // The complete answer puts another film first; what is on screen must not move.
    await route.fulfill({
      json: {
        movies: [{ ...movies[0], id: 'tt0000001', title: 'Fixture Film 29 Again' }, ...movies],
      },
    });
  });
  // Neither the first library page nor Discover has loaded this film.
  await expect(page.locator('[data-movie-id="30"]')).toHaveCount(0);
  await field(page).fill('Fixture Film 29');
  await expect(row(page, 'Fixture Film 29')).toBeVisible();
  await expect(page.locator('.search-status')).toContainText('Searching…');
  await row(page, 'Fixture Film 29').getByRole('button', { name: 'Save Fixture Film 29' }).click();
  await expect.poll(async () => (await saved(page, '30')).saved).toBe(true);
  release();
  await expect(page.locator('[data-search-result]')).toHaveCount(2);
  await expect(page.locator('[data-search-result] strong')).toHaveText([
    'Fixture Film 29',
    'Fixture Film 29 Again',
  ]);
  await expect(
    page.getByRole('button', { name: 'Remove Fixture Film 29 from your library' }),
  ).toBeVisible();
});
