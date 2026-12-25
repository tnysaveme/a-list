import { test, expect, type Page } from '@playwright/test';
import { saveData } from './data-saver';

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

const origin = { origin: 'http://127.0.0.1:4317' };
const act = (page: Page, action: string, ids: string[]) =>
  page.request.post('/api/library', { data: { action, ids }, headers: origin });
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, ...(typeof name === 'string' && { exact: true }) });
const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { name });
const cards = (page: Page) => page.locator('#main .movie-card[data-movie-id]');
const place = (page: Page) => page.evaluate(() => Math.round(scrollY));

/** Every list and revision read, in order: "catalogue", "library:watched", "revision". */
function lists(page: Page) {
  const seen: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (request.method() !== 'GET') return;
    if (url.pathname === '/api/catalogue') seen.push('catalogue');
    if (url.pathname === '/api/revision') seen.push('revision');
    if (url.pathname === '/api/library') seen.push(`library:${url.searchParams.get('filter')}`);
  });
  return seen;
}

/** Notes whether placeholders were ever on screen, however briefly. */
const watchPlaceholders = (page: Page) =>
  page.evaluate(() => {
    const seen = window as unknown as { placeholders: boolean };
    seen.placeholders = false;
    new MutationObserver(() => {
      if (document.querySelector('.collection-skeleton')) seen.placeholders = true;
    }).observe(document.body, { childList: true, subtree: true });
  });
const sawPlaceholders = (page: Page) =>
  page.evaluate(() => (window as unknown as { placeholders: boolean }).placeholders);

test('lists one tap away are read ahead once, so opening them starts with films', async ({
  page,
}) => {
  await act(page, 'watch', ['1', '2']);
  await act(page, 'download', ['3']);
  const seen = lists(page);
  await page.goto('/');
  await expect(cards(page)).toHaveCount(24);
  const ahead = ['catalogue', 'library:downloaded', 'library:watched'];
  await expect.poll(() => seen).toEqual(ahead);
  await watchPlaceholders(page);
  await button(page, 'Discover').click();
  await expect(cards(page)).toHaveCount(25);
  await button(page, /^my library/i).click();
  await button(page, 'Watched').click();
  await expect(heading(page, /Watched Films/)).toBeVisible();
  await expect(cards(page)).toHaveCount(2);
  await button(page, 'Downloaded').click();
  await expect(cards(page)).toHaveCount(1);
  expect(await sawPlaceholders(page)).toBe(false);
  expect(seen).toEqual(ahead);
});

test('a list opened while it is being read ahead waits for the same answer', async ({ page }) => {
  const seen = lists(page);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/catalogue?*', async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto('/');
  await expect.poll(() => seen).toEqual(['catalogue']);
  await button(page, 'Discover').click();
  await expect(page.locator('#main .collection-skeleton')).toBeVisible();
  release();
  await expect(cards(page)).toHaveCount(25);
  expect(seen).toEqual(['catalogue']);
});

test('a change made here refills the shelves it cleared, once for several taps', async ({
  page,
}) => {
  const seen = lists(page);
  await page.goto('/');
  await expect.poll(() => seen).toEqual(['catalogue']);
  for (const film of ['00', '01']) {
    await button(page, `View Fixture Film ${film}`).click();
    await button(page, 'Mark as Watched').click();
    await expect(button(page, `View Fixture Film ${film}`)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  await expect.poll(() => seen.includes('library:watched'), { timeout: 10_000 }).toBe(true);
  await page.waitForTimeout(300);
  const before = [...seen];
  await button(page, 'Watched').click();
  await expect(cards(page)).toHaveCount(2);
  expect(seen).toEqual(before);
});

test('Data Saver reads a list only when it is opened', async ({ page }) => {
  await saveData(page);
  const seen = lists(page);
  await page.goto('/');
  await expect(cards(page)).toHaveCount(25);
  await page.waitForTimeout(1500);
  expect(seen).toEqual([]);
  await button(page, 'Discover').click();
  await expect(cards(page)).toHaveCount(25);
  expect(seen).toEqual(['catalogue']);
});

test('the old list stays on screen until the new one covers it, and never gets in the way', async ({
  page,
}) => {
  await act(page, 'watch', ['1']);
  const seen = lists(page);
  await page.goto('/');
  await expect.poll(() => seen).toContain('library:watched');
  await page.evaluate(() => {
    const seen = window as unknown as { cover: number[] };
    seen.cover = [];
    const opacity = (node: Element | null) => (node ? Number(getComputedStyle(node).opacity) : 0);
    const note = () => {
      const live = ['.section-content', '.library-content'].reduce(
        (total, name) => total * opacity(document.querySelector(`#main ${name}`)),
        1,
      );
      const copies = [...document.querySelectorAll('.content-ghosts > div')];
      seen.cover.push(copies.reduce((bare, copy) => bare * (1 - opacity(copy)), 1 - live));
      requestAnimationFrame(note);
    };
    note();
  });
  const copies = page.locator('.content-ghosts > *');
  for (const [name, title] of [
    ['Discover', 'Discover'],
    [/^my library/i, 'Your Library'],
    ['Watched', /Watched Films/],
    ['To Watch', /Saved Films/],
  ] as const) {
    await button(page, name).click();
    await expect(heading(page, title)).toBeVisible();
    await expect(copies).toHaveCount(0);
  }
  const bare = await page.evaluate(() =>
    Math.max(...(window as unknown as { cover: number[] }).cover),
  );
  expect(bare, 'how much of the page showed through at worst').toBeLessThan(0.4);

  await page.addStyleTag({ content: ':root { --dur-view: 6000ms; }' });
  await button(page, 'Discover').click();
  await expect(copies).toHaveCount(1);
  await expect(page.locator('.content-ghosts [data-movie-id], .content-ghosts [id]')).toHaveCount(
    0,
  );
  await expect(heading(page, 'Your Library')).toHaveCount(0);
  // The new list answers taps while the old one is still fading.
  await cards(page).first().getByRole('button', { name: /^View/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  // The keyboard ends all motion at once.
  await page.keyboard.press('Escape');
  await expect(copies).toHaveCount(0);
});

test('each section keeps its place, and its own tab leads back to the top', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto('/');
  await expect(cards(page)).toHaveCount(25);
  await page.evaluate(() => scrollTo(0, 900));
  await button(page, 'Discover').click();
  await expect(heading(page, 'Discover')).toBeVisible();
  await expect(cards(page)).toHaveCount(25);
  expect(await place(page), 'a section opens at its top the first time').toBe(0);
  await page.evaluate(() => scrollTo(0, 1500));
  await button(page, /^my library/i).click();
  await expect(heading(page, 'Your Library')).toBeAttached();
  expect(await place(page)).toBe(900);
  await button(page, 'Discover').click();
  await expect(heading(page, 'Discover')).toBeAttached();
  expect(await place(page)).toBe(1500);
  await page.goBack();
  await expect(heading(page, 'Your Library')).toBeAttached();
  await expect.poll(() => place(page)).toBe(900);
  await button(page, /^my library/i).click();
  await expect.poll(() => place(page)).toBe(0);
});

test('an older list is shown at once, checked, and updated only if it changed', async ({
  page,
}) => {
  await act(page, 'watch', ['1']);
  await page.clock.install();
  const seen = lists(page);
  await page.goto('/');
  await expect.poll(() => seen).toEqual(['catalogue', 'library:watched']);
  await expect(cards(page)).toHaveCount(25);
  // Only the open list is checked each minute.
  await page.clock.fastForward(61_000);
  await expect.poll(() => seen).toEqual(['catalogue', 'library:watched', 'revision']);
  seen.length = 0;
  await watchPlaceholders(page);
  await button(page, 'Discover').click();
  await expect(cards(page)).toHaveCount(25);
  await expect.poll(() => seen, 'unchanged').toEqual(['revision']);

  // The minute check in Discover also learns that the library has changed.
  await act(page, 'watch', ['2']);
  await page.clock.fastForward(61_000);
  await expect.poll(() => seen.filter((read) => read === 'revision')).toHaveLength(2);
  await expect.poll(() => seen, 'Discover has caught up').toContain('catalogue');
  seen.length = 0;
  // Hold the update back, to see what is on screen before it arrives.
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/library?*', async (route) => {
    await gate;
    await route.continue();
  });
  await button(page, /^my library/i).click();
  await expect(heading(page, 'Your Library')).toBeVisible();
  await expect(page.locator('#main [data-movie-id="2"]')).toBeVisible();
  release();
  await expect(page.locator('#main [data-movie-id="2"]')).toHaveCount(0);
  expect(seen[0], 'changed').toBe('library:all');
  expect(await sawPlaceholders(page)).toBe(false);
});

test('leaving Privacy shows the library outline at once, but only to someone who came from it', async ({
  page,
}) => {
  await page.goto('/');
  await expect(cards(page)).toHaveCount(25);
  await button(page, 'Open A-List menu').click();
  await page.getByRole('menuitem', { name: /Privacy/ }).click();
  await expect(heading(page, 'Your Data')).toBeVisible();
  let holding = true;
  const release: (() => void)[] = [];
  await page.route(
    (url) => url.pathname === '/',
    async (route) => {
      if (holding) await new Promise<void>((resolve) => release.push(resolve));
      await route.continue();
    },
  );
  const outline = page.locator('.home-outline');
  await page.getByRole('link', { name: 'Back to A-List' }).click();
  await expect(outline).toBeVisible();
  await expect(outline.locator('h1')).toHaveText('Your Library');
  await expect(page.getByText('Opening your library…')).toBeAttached();
  expect(new URL(page.url()).pathname).toBe('/privacy');
  holding = false;
  for (const open of release) open();
  await expect(cards(page)).toHaveCount(25);
  await expect(outline).toHaveCount(0);

  holding = true;
  await page.goto('/privacy');
  release.length = 0;
  await page.getByRole('link', { name: 'Back to A-List' }).click();
  await expect.poll(() => release.length).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  await expect(outline).toHaveCount(0);
  holding = false;
  for (const open of release) open();
  await expect(cards(page)).toHaveCount(25);
});

test('the browser’s Back button from Privacy brings the library up to date', async ({ page }) => {
  await page.goto('/');
  await expect(cards(page)).toHaveCount(25);
  await button(page, 'Remove Fixture Film 00 from your library').click();
  await expect(button(page, 'Undo')).toBeVisible();
  await expect
    .poll(async () => {
      const reply = await page.request.get('/api/library/membership?ids=1');
      return (await reply.json()).membership['1'];
    })
    .toBe(false);
  await button(page, 'Open A-List menu').click();
  await page.getByRole('menuitem', { name: /Privacy/ }).click();
  await expect(heading(page, 'Your Data')).toBeVisible();
  const seen = lists(page);
  await page.goBack();
  await expect(heading(page, 'Your Library')).toBeVisible();
  await expect.poll(() => seen).toContain('library:all');
  await expect(page.locator('#main [data-movie-id="1"]')).toHaveCount(0);
});
