import { test, expect } from '@playwright/test';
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

const poster = 'http://127.0.0.1:4318/poster.jpg';
type Page = import('@playwright/test').Page;

async function openLibrary(page: Page) {
  await page.request.post('http://127.0.0.1:4318/_control', {
    data: { movieMetadata: { 1: { poster }, 2: { poster } } },
  });
  await page.goto('/');
  const card = page.locator('.movie-card').first();
  await expect
    .poll(() => card.locator('img').evaluate((img: HTMLImageElement) => img.currentSrc))
    .toContain('poster.jpg');
  await expect
    .poll(() => card.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(10);
  return card;
}

/** Counts flights from the moment the page is ready, however brief. */
async function countFlights(page: Page) {
  await page.evaluate(() => {
    const seen = window as unknown as { flights: number };
    seen.flights = 0;
    new MutationObserver((records) => {
      for (const record of records)
        for (const node of record.addedNodes)
          if (node instanceof HTMLElement && node.className === 'poster-flight') seen.flights++;
    }).observe(document.body, { childList: true });
  });
  return () => page.evaluate(() => (window as unknown as { flights: number }).flights);
}

for (const width of [390, 1280]) {
  test(`a pressed poster travels from its card to its place in the details at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    const card = await openLibrary(page);
    await page.addStyleTag({ content: ':root { --dur-sheet: 4s; }' });
    const button = card.locator('.poster-button');
    await button.scrollIntoViewIfNeeded();
    await button.click();
    const flight = page.locator('.poster-flight');
    await expect(flight).toHaveCount(1);
    const { start, card: from } = await flight.evaluate((el) => {
      const [animation] = el.getAnimations();
      animation.pause();
      animation.currentTime = 0;
      const box = (node: Element) => {
        const { x, y, width } = node.getBoundingClientRect();
        return { x, y, width };
      };
      return { start: box(el), card: box(document.querySelector('.movie-card .poster-button')!) };
    });
    // The card may still be lifted by the pointer, which moves it by a few pixels.
    for (const side of ['x', 'y', 'width'] as const)
      expect(Math.abs(start[side] - from[side]), side).toBeLessThanOrEqual(8);
    const { end, frame } = await flight.evaluate((el) => {
      const dialog = document.querySelector('.movie-dialog')!;
      for (const animation of dialog.getAnimations()) animation.finish();
      const [animation] = el.getAnimations();
      animation.currentTime = 3999.9;
      const box = (node: Element) => {
        const { x, y, width } = node.getBoundingClientRect();
        return { x, y, width };
      };
      return { end: box(el), frame: box(document.querySelector('.film-poster-frame')!) };
    });
    for (const side of ['x', 'y', 'width'] as const)
      expect(Math.abs(end[side] - frame[side]), side).toBeLessThanOrEqual(1);
    await flight.evaluate((el) => el.getAnimations()[0].finish());
    await expect(flight).toHaveCount(0);
    await expect(page.locator('.film-poster-frame')).toHaveCSS('opacity', '1');
  });
}

test('closing mid-flight leaves nothing behind, and keyboard or reduced motion never starts one', async ({
  page,
}) => {
  const card = await openLibrary(page);
  const flights = await countFlights(page);
  const button = card.locator('.poster-button');
  await button.click();
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(page.locator('.poster-flight')).toHaveCount(0);
  expect(await flights()).toBe(1);
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.movie-dialog')).toHaveCSS('opacity', '1');
  await expect(page.locator('.film-poster-frame')).toHaveCSS('opacity', '1');
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await button.click();
  await expect(page.locator('.movie-dialog')).toHaveCSS('opacity', '1');
  await expect(page.locator('.film-poster-frame')).toHaveCSS('opacity', '1');
  expect(await flights()).toBe(1);
});

test('a film without artwork opens without a flight', async ({ page }) => {
  await page.goto('/');
  const flights = await countFlights(page);
  await page.locator('.movie-card .poster-button').first().click();
  await expect(page.locator('.movie-dialog')).toHaveCSS('opacity', '1');
  expect(await flights()).toBe(0);
});

test('phone section tabs stay in reach, step aside for typing and selecting, and lead to the top', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto('/');
  const tabs = page.locator('.main-nav');
  await expect(tabs).toBeInViewport();
  await page.evaluate(() => window.scrollTo(0, 600));
  await expect(tabs).toBeInViewport();
  await page.getByRole('button', { name: 'Discover', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Discover', exact: true })).toBeInViewport();
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await page.evaluate(() => window.scrollTo(0, 600));
  await page.getByRole('button', { name: 'Discover', exact: true }).click();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  await page.getByRole('combobox', { name: 'Search films' }).click();
  await expect(tabs).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(tabs).toBeVisible();
  await page.getByRole('button', { name: /^my library/i }).click();
  await page.getByRole('button', { name: 'Select Films', exact: true }).click();
  await page.locator('.movie-card .poster-button').first().click();
  await expect(page.locator('.batch-bar')).toBeVisible();
  await expect(tabs).toBeHidden();
});

test('messages and the last films stay clear of the floating section tabs', async ({ page }) => {
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    await page
      .locator('.movie-card')
      .first()
      .getByRole('button', { name: /^remove/i })
      .click();
    const toast = page.locator('.toast');
    await expect(toast).toBeVisible();
    await expect
      .poll(async () => {
        const message = (await toast.boundingBox())!,
          tabs = (await page.locator('.nav-tabs').boundingBox())!;
        return message.y + message.height <= tabs.y;
      })
      .toBe(true);
    // Removing the film reflows the grid, so the end of the page can still be moving.
    await expect
      .poll(
        async () => {
          await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
          const footer = (await page.locator('#main .site-footer').boundingBox())!,
            tabs = (await page.locator('.nav-tabs').boundingBox())!;
          return footer.y + footer.height <= tabs.y;
        },
        { message: `${width}px` },
      )
      .toBe(true);
  }
});

test('opening a film restyles the page once, not on every step', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const changes = await page.evaluate(async () => {
    const seen: string[] = [getComputedStyle(document.body).pointerEvents];
    new MutationObserver(() => seen.push(getComputedStyle(document.body).pointerEvents)).observe(
      document.body,
      { attributes: true },
    );
    document.querySelector<HTMLElement>('.movie-card .poster-button')!.click();
    await new Promise((resolve) => setTimeout(resolve, 700));
    return [...new Set(seen)];
  });
  expect(changes).toEqual(['auto']);
});
