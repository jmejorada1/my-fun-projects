import type { Locator, Page } from '@playwright/test';
import { uniqueName } from './support/api.ts';
import { entryCard, expect, filtersToggle, signIn, test } from './support/fixtures.ts';
import { COLOR_SCHEMES, captureScreen, reportAccessibility } from './support/screens.ts';

/** Tabs until `target` has focus: a date input takes one Tab per segment. */
async function tabTo(page: Page, target: Locator, maxTabs = 4): Promise<void> {
  for (let i = 0; i < maxTabs; i++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((el) => el === document.activeElement)) {
      return;
    }
  }
  await expect(target).toBeFocused();
}

test('the person picker works with the keyboard alone', async ({ page, api }) => {
  const person = await api.createPerson(uniqueName('Keyboard Kim'));
  await signIn(page, api.user);
  await page.goto('/entries/new');

  const picker = page.getByRole('textbox', { name: 'Who did it' });
  await picker.focus();
  await page.keyboard.type(person.displayName);
  await expect(page.getByRole('option', { name: person.displayName })).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');

  await expect(page.getByText(`${person.displayName} · Work`)).toBeVisible();
});

test('the filters can be reached and cleared with the keyboard', async ({ page, api }) => {
  const person = await api.createPerson(uniqueName('Filter Fran'));
  await api.createEntry(person, uniqueName('Only entry'), { occurredAt: new Date().toISOString() });
  await signIn(page, api.user);

  await page.getByRole('searchbox', { name: 'Search entries' }).focus();
  await page.keyboard.type('nothing matches this');
  await expect(page.getByRole('article')).toHaveCount(0);
  if (await filtersToggle(page).isVisible()) {
    await tabTo(page, filtersToggle(page));
    await page.keyboard.press('Enter');
  }

  for (const name of [
    'Person',
    'Context',
    'Category',
    'Response tag',
    'Outcome',
    'Status',
    'Screenshots',
    'From',
    'To',
  ]) {
    await tabTo(page, page.getByLabel(name, { exact: true }));
  }
  await tabTo(page, page.getByRole('button', { name: 'Clear filters' }));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('article')).toHaveCount(1);
});

test('the delete dialog traps focus, closes on Escape and returns focus', async ({
  page,
  api,
}, testInfo) => {
  const person = await api.createPerson(uniqueName('Dialog Dee'));
  const body = uniqueName('Keyboard delete');
  await api.createEntry(person, body, { occurredAt: new Date().toISOString() });
  await signIn(page, api.user);
  const deleteButton = entryCard(page, body).getByRole('button', { name: 'Delete' });

  await deleteButton.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  for (const colorScheme of COLOR_SCHEMES) {
    await page.emulateMedia({ colorScheme });
    await reportAccessibility(page, testInfo, `delete-dialog-${colorScheme}`);
    await captureScreen(page, testInfo, `delete-dialog-${colorScheme}`);
  }

  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Delete entry' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(deleteButton).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(entryCard(page, body)).toHaveCount(0);
});
