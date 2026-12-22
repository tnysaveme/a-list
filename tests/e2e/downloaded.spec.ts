import { expect, test, type Page } from '@playwright/test';

const origin = { origin: 'http://127.0.0.1:4317' };
const state = async (page: Page, id: string) => {
  const body = (await (await page.request.get(`/api/library/membership?ids=${id}`)).json()) as {
    membership: Record<string, boolean>;
    watched: Record<string, string | null>;
    downloaded: Record<string, string | null>;
  };
  return {
    saved: body.membership[id],
    watched: body.watched[id],
    downloaded: body.downloaded[id],
  };
};
const act = (page: Page, action: string, ids: string[]) =>
  page.request.post('/api/library', { data: { action, ids }, headers: origin });
const feed = async (page: Page) => {
  const { feedPath } = (await (
    await page.request.post('/api/init', { data: {}, headers: origin })
  ).json()) as {
    feedPath: string;
  };
  return (await page.request.get(feedPath)).text();
};
const shelf = (page: Page, name: string) =>
  page.locator('.library-sections').getByRole('button', { name, exact: true });
const card = (page: Page, id: string) => page.locator(`.movie-grid [data-movie-id="${id}"]`);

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

test('a downloaded film leaves To Watch and the calendar without being marked watched', async ({
  page,
}) => {
  await page.goto('/');
  expect(await feed(page)).toContain('Fixture Film 00');
  await page.getByRole('button', { name: 'View Fixture Film 00', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Mark as Downloaded', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Move to To Watch', exact: true })).toBeEnabled();
  await expect(dialog.getByRole('button', { name: 'Mark as Watched', exact: true })).toBeEnabled();
  await expect(dialog).toContainText('Kept out of your calendar feed');
  await page.keyboard.press('Escape');
  await expect(page.locator('.toast')).toContainText('Fixture Film 00 marked as downloaded.');
  await expect(card(page, '1')).toHaveCount(0);
  expect(await feed(page)).not.toContain('Fixture Film 00');
  const marked = await state(page, '1');
  expect(marked).toMatchObject({ saved: true, watched: null });
  expect(marked.downloaded).toBeTruthy();

  await shelf(page, 'Watched').click();
  await expect(page.getByText('No Watched Films Yet')).toBeVisible();
  await shelf(page, 'Downloaded').click();
  await expect(page).toHaveURL(/filter=downloaded/);
  await expect(page.getByRole('heading', { name: /^Downloaded/ })).toBeVisible();
  await expect(card(page, '1').locator('.movie-shelf')).toContainText(/Downloaded · \w+/);
  await expect(page.locator('.movie-grid .movie-card')).toHaveCount(1);
  await page.reload();
  await expect(card(page, '1')).toBeVisible();

  await page.getByRole('button', { name: 'View Fixture Film 00', exact: true }).click();
  await page.getByRole('button', { name: 'Move to To Watch', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Mark as Downloaded', exact: true })).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(page.getByText('No Downloaded Films Yet')).toBeVisible();
  expect((await state(page, '1')).downloaded).toBeNull();
  expect(await feed(page)).toContain('Fixture Film 00');
});

test('watching a downloaded film moves it to Watched, and unwatching returns it to Downloaded', async ({
  page,
}) => {
  await act(page, 'download', ['1']);
  const original = (await state(page, '1')).downloaded;
  await page.goto('/?section=library&filter=downloaded&sort=added');
  await page.getByRole('button', { name: 'View Fixture Film 00', exact: true }).click();
  await page.getByRole('button', { name: 'Mark as Watched', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Mark as Unwatched', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Mark as Downloaded', exact: true })).toHaveCount(
    0,
  );
  await page.keyboard.press('Escape');
  await expect(card(page, '1')).toHaveCount(0);
  await shelf(page, 'Watched').click();
  await expect(card(page, '1')).toBeVisible();
  await page.getByRole('button', { name: 'View Fixture Film 00', exact: true }).click();
  await page.getByRole('button', { name: 'Mark as Unwatched', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Move to To Watch', exact: true })).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(page.locator('.toast')).toContainText('Fixture Film 00 moved to Downloaded.');
  expect(await state(page, '1')).toEqual({ saved: true, watched: null, downloaded: original });
  expect(await feed(page)).not.toContain('Fixture Film 00');
});

test('selected films can be downloaded together, and Undo restores the original dates', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Select Films', exact: true }).click();
  for (const film of ['00', '01'])
    await page.getByRole('checkbox', { name: `Select Fixture Film ${film}`, exact: true }).check();
  await page.locator('.batch-bar').getByRole('button', { name: 'Mark Downloaded' }).click();
  const toast = page.locator('.toast');
  await expect(toast).toContainText('2 films marked as downloaded.');
  await expect(card(page, '1')).toHaveCount(0);
  await toast.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(toast).toContainText('2 films moved to To Watch.');
  await expect(card(page, '1')).toBeVisible();
  expect((await state(page, '2')).downloaded).toBeNull();

  await act(page, 'download', ['1']);
  const original = (await state(page, '1')).downloaded;
  await page.goto('/?section=library&filter=downloaded&sort=added');
  await page.getByRole('button', { name: 'Select Films', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Select Fixture Film 00', exact: true }).check();
  await page.locator('.batch-bar').getByRole('button', { name: 'Move to To Watch' }).click();
  await expect(toast).toContainText('Fixture Film 00 moved to To Watch.');
  await toast.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(toast).toContainText('Fixture Film 00 marked as downloaded.');
  await expect(card(page, '1')).toBeVisible();
  expect((await state(page, '1')).downloaded).toBe(original);
});

test('a failed download change leaves the film in To Watch and explains the problem', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'View Fixture Film 00', exact: true }).click();
  await page.route('**/api/library', (route) =>
    route.fulfill({ status: 503, json: { error: 'Fixture failure' } }),
  );
  await page.getByRole('button', { name: 'Mark as Downloaded', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Couldn’t update downloaded status');
  await expect(page.getByRole('button', { name: 'Mark as Downloaded', exact: true })).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(card(page, '1')).toBeVisible();
  expect((await state(page, '1')).downloaded).toBeNull();
});

test('the poster button removes and re-adds a film, and Undo keeps its shelf', async ({ page }) => {
  await act(page, 'download', ['1']);
  const original = (await state(page, '1')).downloaded;
  await page.goto('/?section=library&filter=downloaded&sort=added');
  await card(page, '1')
    .getByRole('button', { name: 'Remove Fixture Film 00 from your library', exact: true })
    .click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(card(page, '1')).toHaveCount(0);
  const toast = page.locator('.toast');
  await expect(toast).toContainText('Fixture Film 00 removed from your library.');
  expect((await state(page, '1')).saved).toBe(false);
  await toast.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(card(page, '1')).toBeVisible();
  expect(await state(page, '1')).toEqual({ saved: true, watched: null, downloaded: original });

  await page.getByRole('button', { name: 'Discover', exact: true }).click();
  const film = page.locator('.movie-card[data-movie-id="2"]');
  const remove = film.getByRole('button', {
    name: 'Remove Fixture Film 01 from your library',
    exact: true,
  });
  await remove.focus();
  await page.keyboard.press('Enter');
  const save = film.getByRole('button', { name: 'Save Fixture Film 01', exact: true });
  await expect(save).toBeEnabled();
  await expect(save).toBeFocused();
  expect((await state(page, '2')).saved).toBe(false);
  await page.keyboard.press('Enter');
  await expect(remove).toBeEnabled();
  await expect(remove).toBeFocused();
  expect((await state(page, '2')).saved).toBe(true);
});

test('To Watch points to Downloaded when nothing is left to watch', async ({ page, request }) => {
  await request.post('http://127.0.0.1:4318/_control', { data: { libraryIds: ['1'] } });
  await act(page, 'download', ['1']);
  await page.goto('/');
  await page.getByRole('button', { name: 'Browse Downloaded', exact: true }).click();
  await expect(card(page, '1')).toBeVisible();
});

for (const width of [320, 390])
  test(`three shelves and film actions fit evenly at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 780 });
    await page.goto('/');
    await expect(card(page, '1')).toBeVisible();
    const geometry = (selector: string) =>
      page.locator(selector).evaluateAll((nodes) =>
        nodes.map((node) => {
          const rect = node.getBoundingClientRect();
          return {
            top: Math.round(rect.top),
            height: Math.round(rect.height),
            clipped: node.scrollWidth > node.clientWidth + 1,
          };
        }),
      );
    const even = async (selector: string, count: number) => {
      const boxes = await geometry(selector);
      expect(boxes).toHaveLength(count);
      expect(new Set(boxes.map((box) => `${box.top}:${box.height}`)).size).toBe(1);
      expect(boxes.some((box) => box.clipped)).toBe(false);
    };
    await even('.library-sections > button', 3);
    await page.getByRole('button', { name: 'View Fixture Film 00', exact: true }).click();
    const actions = page.locator('.dialog-mobile-actions');
    await expect(actions.getByRole('button', { name: 'Mark as Downloaded' })).toBeInViewport();
    await even('.dialog-mobile-actions .film-control', 3);
    await actions.getByRole('button', { name: 'Mark as Downloaded' }).click();
    await expect(actions.getByRole('button', { name: 'Move to To Watch' })).toBeEnabled();
    await even('.dialog-mobile-actions .film-control', 3);
  });
