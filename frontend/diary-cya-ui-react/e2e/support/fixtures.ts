import { type Locator, type Page, test as base, expect } from '@playwright/test';
import type { DiaryUser } from '../../src/core/session.ts';
import type { Person } from '../../src/diary/timeline.ts';
import { DiaryApi } from './api.ts';

/** Every test gets its own user, so tests can run in parallel. */
export const test = base.extend<{ api: DiaryApi }>({
  api: async ({ request }, use) => {
    await use(await DiaryApi.registerUser(request));
  },
});

export { expect };

export async function signIn(page: Page, user: DiaryUser): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Username').fill(user.username);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Timeline' })).toBeVisible();
}

export function entryCards(page: Page): Locator {
  return page.getByRole('article');
}

export function entryCard(page: Page, bodyText: string): Locator {
  return entryCards(page).filter({ hasText: bodyText });
}

/** Opens an entry's detail page from its timeline card. */
export async function openEntry(page: Page, bodyText: string): Promise<void> {
  await entryCard(page, bodyText)
    .getByRole('link', { name: /^Details/ })
    .click();
  await expect(page.getByRole('heading', { name: 'History' })).toBeVisible();
}

/** The detail page's list of earlier versions, newest first. */
export function earlierVersions(page: Page): Locator {
  return page.getByRole('list', { name: 'Earlier versions, newest first' }).getByRole('listitem');
}

/** The first "Before" value in a version's changes: what the first changed field was. */
export function beforeValue(version: Locator): Locator {
  return version
    .getByRole('definition')
    .filter({ hasText: /^Before/ })
    .first();
}

/** The entry detail's response cards, oldest first. */
export function responseCards(page: Page): Locator {
  return page.getByRole('list', { name: 'My responses, oldest first' }).getByRole('article');
}

export function responseCard(page: Page, bodyText: string): Locator {
  return responseCards(page).filter({ hasText: bodyText });
}

/** A tag picker's checkbox for one tag. */
export function tagBox(page: Page, tag: string): Locator {
  return page.getByRole('checkbox', { name: tag, exact: true });
}

/** The Filters toggle. It shows only at phone width, where the other filters fold away. */
export function filtersToggle(page: Page): Locator {
  return page.getByRole('button', { name: /^Filters/ });
}

/** Unfolds the filters if they're folded away, so every width can use them. */
export async function showFilters(page: Page): Promise<void> {
  const toggle = filtersToggle(page);
  if (await toggle.isVisible()) {
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  }
}

/** Clicks Delete on the card and answers the warning. The one place that knows how it asks. */
export async function confirmDelete(card: Locator, accept: boolean): Promise<void> {
  await card.getByRole('button', { name: 'Delete' }).click();
  const dialog = card.page().getByRole('alertdialog');
  await dialog.getByRole('button', { name: accept ? 'Delete entry' : 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
}

/** Picks an existing person in the picker whose input has this label. */
export async function pickPerson(page: Page, label: string, person: Person): Promise<void> {
  await page.getByLabel(label, { exact: true }).fill(person.displayName);
  await page.getByRole('option', { name: person.displayName, exact: true }).click();
}

/** `YYYY-MM-DDTHH:mm` in UTC, the config's browser timezone, for a datetime-local input. */
export function dateTimeInput(date: Date): string {
  return date.toISOString().slice(0, 16);
}

export function daysAgo(days: number, extraHours = 0): Date {
  return new Date(Date.now() - (days * 24 + extraHours) * 60 * 60 * 1000);
}
