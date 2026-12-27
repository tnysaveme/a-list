import type { Page } from '@playwright/test';

type Name = 'Filter Films' | 'Sort Films';
/** The control, named by its label and its current choice. */
export const choice = (page: Page, name: Name) =>
  page.getByRole('button', { name: new RegExp(`^${name}: `) });
export async function choose(page: Page, name: Name, label: string) {
  await choice(page, name).click();
  await page.getByRole('menuitemradio', { name: label, exact: true }).click();
}
