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
  await expect(toast).toContainText('Film restored to your library.');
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

test('saved-film actions stay apart at large text sizes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'View Fixture Film 00', exact: true }).click();
  const labels = page.locator('.dialog-mobile-actions .film-control > span');
  await expect(labels).toHaveText(['Remove', 'Downloaded', 'Watched']);
  const rows = () =>
    labels.evaluateAll((nodes) => {
      const boxes = nodes.map((node) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return range.getBoundingClientRect();
      });
      const overlaps = boxes.some((a, i) =>
        boxes
          .slice(i + 1)
          .some(
            (b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom,
          ),
      );
      return { overlaps, rows: new Set(boxes.map((box) => Math.round(box.top))).size };
    });
  expect(await rows()).toEqual({ overlaps: false, rows: 1 });
  for (const [width, scale] of [
    [320, 130],
    [360, 150],
    [390, 200],
    [430, 200],
  ]) {
    // The text size comes first: Chromium rechecks the sheet's own width rule as it resizes.
    await page.addStyleTag({ content: `:root { font-size: ${scale}%; }` });
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(rows).toEqual({ overlaps: false, rows: 3 });
    await expect(page.getByRole('button', { name: 'Done', exact: true })).toBeInViewport();
  }
});

/** Holds every membership read, so nothing can be confirmed until `release` runs. */
async function holdConfirmation(page: Page) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/library/membership?**', async (route) => {
    await gate;
    await route.continue();
  });
  return release;
}
const rejectWrites = (page: Page) =>
  page.route('**/api/library', (route) =>
    route.fulfill({ status: 503, json: { error: 'Fixture failure' } }),
  );

test('poster taps remove films at once and are confirmed together with one Undo', async ({
  page,
}) => {
  await page.goto('/');
  const heading = page.locator('.heading-count');
  const before = Number(await heading.innerText());
  const release = await holdConfirmation(page);
  try {
    for (const [id, film] of [
      ['1', '00'],
      ['2', '01'],
      ['3', '02'],
    ]) {
      await card(page, id).hover();
      await card(page, id)
        .getByRole('button', { name: `Remove Fixture Film ${film} from your library` })
        .click();
      await expect(card(page, id)).toHaveCount(0);
    }
    await expect(heading).toHaveText(String(before - 3));
    await expect(page.locator('.toast')).toHaveCount(0);
    expect((await state(page, '1')).saved).toBe(true);
  } finally {
    release();
  }
  const toast = page.locator('.toast');
  await expect(toast).toContainText('2 films removed from your library.');
  for (const id of ['1', '2', '3']) expect((await state(page, id)).saved).toBe(false);
  await expect(heading).toHaveText(String(before - 3));
  await toast.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(card(page, '2')).toBeVisible();
  await expect(card(page, '3')).toBeVisible();
  await expect(toast).toContainText('Films restored to your library.');
});

test('a rejected poster removal puts the film back in place with the reason', async ({ page }) => {
  await page.goto('/');
  const ids = () =>
    page
      .locator('.movie-grid > .movie-card')
      .evaluateAll((cards) => cards.map((node) => (node as HTMLElement).dataset.movieId));
  const heading = page.locator('.heading-count');
  const before = await ids(),
    total = await heading.innerText();
  await rejectWrites(page);
  const release = await holdConfirmation(page);
  try {
    await card(page, '2').hover();
    await card(page, '2').locator('.save-button').click();
    await expect(card(page, '2')).toHaveCount(0);
  } finally {
    release();
  }
  await expect(page.getByRole('alert').filter({ hasText: 'wasn’t removed' })).toBeVisible();
  await expect(card(page, '2')).toBeVisible();
  expect(await ids()).toEqual(before);
  await expect(heading).toHaveText(total);
});

test('details, shelves and counts show a download before it is confirmed', async ({ page }) => {
  await page.goto('/');
  const heading = page.locator('.heading-count');
  const before = Number(await heading.innerText());
  await page.getByRole('button', { name: 'View Fixture Film 00', exact: true }).click();
  const dialog = page.getByRole('dialog');
  let release = await holdConfirmation(page);
  try {
    const mark = dialog.getByRole('button', { name: 'Mark as Downloaded', exact: true });
    await mark.focus();
    await page.keyboard.press('Enter');
    const moved = dialog.getByRole('button', { name: 'Move to To Watch', exact: true });
    await expect(moved).toBeVisible();
    await expect(moved).toBeFocused();
    await expect(moved).toHaveCSS('opacity', '1');
    await expect(dialog).toContainText('Kept out of your calendar feed');
    await expect(card(page, '1')).toHaveCount(0);
    await expect(heading).toHaveText(String(before - 1));
    await page.keyboard.press('Escape');
    // Another shelf can be opened while the change is still being confirmed.
    await shelf(page, 'Downloaded').click();
  } finally {
    release();
  }
  await expect(card(page, '1')).toBeVisible();
  await expect(page.locator('#main .collection-results')).toHaveAttribute('aria-busy', 'false');

  await page.unroute('**/api/library/membership?**');
  await rejectWrites(page);
  release = await holdConfirmation(page);
  await page.getByRole('button', { name: 'View Fixture Film 00', exact: true }).click();
  try {
    await dialog.getByRole('button', { name: 'Mark as Watched', exact: true }).click();
    await expect(
      dialog.getByRole('button', { name: 'Mark as Unwatched', exact: true }),
    ).toBeVisible();
  } finally {
    release();
  }
  await expect(dialog.getByRole('button', { name: 'Mark as Watched', exact: true })).toBeEnabled();
  await expect(dialog).toContainText('Couldn’t update watched status');
});

test('a batch leaves at once and a rejected batch returns still selected', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Select Films', exact: true }).click();
  const box = page.getByRole('checkbox', { name: 'Select Fixture Film 00', exact: true });
  await box.check();
  await page.getByRole('checkbox', { name: 'Select Fixture Film 01', exact: true }).check();
  await rejectWrites(page);
  const release = await holdConfirmation(page);
  try {
    await page.locator('.batch-bar').getByRole('button', { name: 'Mark Downloaded' }).click();
    await expect(card(page, '1')).toHaveCount(0);
    await expect(card(page, '2')).toHaveCount(0);
    await expect(page.locator('.batch-bar')).toHaveCount(0);
  } finally {
    release();
  }
  await expect(page.locator('.toast')).toContainText('2 remain to check or retry');
  await expect(box).toBeChecked();
  await expect(page.locator('.batch-bar')).toContainText('2 selected');
});

test('the select control is one round mark with a full touch target', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Select Films', exact: true }).click();
  const box = page.getByRole('checkbox', { name: 'Select Fixture Film 00', exact: true });
  for (const layout of ['Grid View', 'List View']) {
    await page.getByRole('button', { name: layout, exact: true }).click();
    await expect(box).toHaveCSS('appearance', 'none');
    await expect(box).toHaveCSS('border-radius', '100px');
    const mark = (await box.boundingBox())!,
      target = (await box.locator('..').boundingBox())!;
    expect(Math.abs(mark.width - mark.height)).toBeLessThan(0.5);
    expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(44);
    await expect(box.locator('..')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  }
  await box.focus();
  await page.keyboard.press('Space');
  await expect(box).toBeChecked();
  await expect(page.locator('.batch-bar')).toContainText('1 selected');
});
