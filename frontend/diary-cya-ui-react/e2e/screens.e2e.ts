import type { Page, TestInfo } from '@playwright/test';
import { type DiaryApi, uniqueName } from './support/api.ts';
import { daysAgo, expect, openEntry, signIn, test } from './support/fixtures.ts';
import {
  COLOR_SCHEMES,
  captureScreen,
  expectNoHorizontalScroll,
  reportAccessibility,
} from './support/screens.ts';

/** Fits the screen, records axe results and a screenshot, in light and dark. */
async function checkScreen(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  for (const colorScheme of COLOR_SCHEMES) {
    await page.emulateMedia({ colorScheme });
    await expectNoHorizontalScroll(page);
    await reportAccessibility(page, testInfo, `${name}-${colorScheme}`);
    await captureScreen(page, testInfo, `${name}-${colorScheme}`);
  }
}

async function seedTimeline(api: DiaryApi): Promise<void> {
  const [alex, sam] = await Promise.all([
    api.createPerson(uniqueName('Alex Rivera'), 'work'),
    api.createPerson(uniqueName('Sam Okafor'), 'family'),
  ]);
  await api.createEntry(alex, 'Interrupted me three times while I presented the migration plan.', {
    occurredAt: daysAgo(2, 3).toISOString(),
    setting: 'meeting',
    categories: ['devalued', 'hostile'],
    severity: 4,
    source: 'firsthand',
    witnessIds: [sam.id],
    quotes: ['We don’t have time for this.'],
  });
  await api.createEntry(sam, 'Told the family I had skipped the dinner on purpose.', {
    occurredAt: daysAgo(0, 5).toISOString(),
  });
}

test('login screen', async ({ page }, testInfo) => {
  await page.goto('/login');
  await expect(page.getByLabel('Username')).toBeVisible();
  await checkScreen(page, testInfo, 'login');
});

test('timeline screen', async ({ page, api }, testInfo) => {
  await seedTimeline(api);
  await signIn(page, api.user);
  await expect(page.getByRole('article')).toHaveCount(2);
  await checkScreen(page, testInfo, 'timeline');
});

test('log entry screen, every section open', async ({ page, api }, testInfo) => {
  await api.createPerson(uniqueName('Alex Rivera'));
  await signIn(page, api.user);
  await page.goto('/entries/new');
  await page.getByText('More details', { exact: true }).click();
  await page.getByText('Effect on me', { exact: true }).click();
  await expect(page.getByLabel('How it made me feel')).toBeVisible();
  await checkScreen(page, testInfo, 'log-entry');
});

test('entry detail screen, with history', async ({ page, api }, testInfo) => {
  const [person, witness] = await Promise.all([
    api.createPerson(uniqueName('Alex Rivera')),
    api.createPerson(uniqueName('Sam Okafor'), 'family'),
  ]);
  const occurredAt = daysAgo(2, 3).toISOString();
  const body = 'Interrupted me three times while I presented the migration plan.';
  const { id } = await api.createEntry(person, body, {
    occurredAt,
    setting: 'meeting',
    categories: ['devalued'],
    severity: 3,
  });
  await api.editEntry(id, body, {
    occurredAt,
    setting: 'meeting',
    categories: ['devalued', 'hostile'],
    severity: 4,
    source: 'firsthand',
    witnessIds: [witness.id],
    quotes: ['We don’t have time for this.'],
    feelings: 'Dismissed in front of the team.',
  });
  await signIn(page, api.user);
  await openEntry(page, body);
  await expect(page.getByRole('heading', { name: 'Version 1' })).toBeVisible();
  await checkScreen(page, testInfo, 'entry-detail');
});

test('edit entry screen', async ({ page, api }, testInfo) => {
  const person = await api.createPerson(uniqueName('Alex Rivera'));
  const { id } = await api.createEntry(person, 'Took credit for my design in the demo.', {
    occurredAt: daysAgo(1).toISOString(),
    setting: 'meeting',
    severity: 3,
    impact: 'My manager thinks it was theirs.',
  });
  await signIn(page, api.user);
  await page.goto(`/entries/${id}/edit`);
  await expect(page.getByLabel('Impact on my work, career or wellbeing')).toBeVisible();
  await checkScreen(page, testInfo, 'edit-entry');
});
