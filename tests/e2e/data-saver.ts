import type { Page } from '@playwright/test';

/**
 * Data Saver, which stops the app reading lists ahead of time (hooks/use-preloaded-lists.ts).
 * Tests that hold back, fail or count a list's requests use it, so that only a tap makes them.
 */
export const saveData = (page: Page) =>
  page.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { saveData: true },
    });
  });
