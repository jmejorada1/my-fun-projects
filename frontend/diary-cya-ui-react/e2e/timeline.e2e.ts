import type { Page } from '@playwright/test';
import type { EntryInput } from '../src/diary/diary-schema.ts';
import { type DiaryApi, uniqueName } from './support/api.ts';
import {
  confirmDelete,
  daysAgo,
  entryCard,
  entryCards,
  expect,
  filtersToggle,
  showFilters,
  signIn,
  test,
} from './support/fixtures.ts';

const GOSSIP = 'Gossip, or talking behind someone’s back';

/** Three entries, created out of date order: A (oldest), B, C (newest). */
async function seedThreeEntries(api: DiaryApi) {
  const [alex, sam] = await Promise.all([
    api.createPerson(uniqueName('Alex'), 'work'),
    api.createPerson(uniqueName('Sam'), 'family'),
  ]);
  const b = uniqueName('B dinner');
  const a = uniqueName('A budget meeting');
  const c = uniqueName('C hallway');
  await api.createEntry(sam, b, { occurredAt: '2026-04-15T12:00:00Z', categories: ['gossip'] });
  await api.createEntry(alex, a, { occurredAt: '2026-03-10T12:00:00Z', categories: ['hostile'] });
  await api.createEntry(alex, c, {
    occurredAt: '2026-05-20T12:00:00Z',
    categories: ['gossip'],
    quotes: ['Never AGAIN'],
    witnessIds: [sam.id],
  });
  return { alex, sam, a, b, c };
}

/** Exactly these entries are shown, in this order. */
async function expectEntries(page: Page, bodies: string[]): Promise<void> {
  await expect(entryCards(page)).toHaveCount(bodies.length);
  for (const [i, body] of bodies.entries()) {
    await expect(entryCards(page).nth(i)).toContainText(body);
  }
}

test('lists entries newest first by when they happened', async ({ page, api }) => {
  const { a, b, c } = await seedThreeEntries(api);
  await signIn(page, api.user);
  await expectEntries(page, [c, b, a]);
});

test('each filter narrows the list, filters combine, and Clear filters resets', async ({
  page,
  api,
}) => {
  const { alex, sam, a, b, c } = await seedThreeEntries(api);
  await signIn(page, api.user);
  await showFilters(page);
  const filters = page.getByRole('form', { name: 'Filter entries' });
  const clear = () => filters.getByRole('button', { name: 'Clear filters' }).click();

  await filters.getByRole('combobox', { name: 'Person' }).selectOption({ label: sam.displayName });
  await expectEntries(page, [c, b]);
  await expect(page.getByRole('status')).toHaveText('Showing 2 of 3 entries.');
  await clear();

  await filters.getByRole('combobox', { name: 'Context' }).selectOption({ label: 'Work' });
  await expectEntries(page, [c, a]);
  await clear();

  await filters.getByRole('combobox', { name: 'Category' }).selectOption({ label: GOSSIP });
  await expectEntries(page, [c, b]);
  await clear();

  await filters.getByLabel('From').fill('2026-04-01');
  await expectEntries(page, [c, b]);
  await filters.getByLabel('To').fill('2026-04-30');
  await expectEntries(page, [b]);
  await clear();

  await filters.getByRole('searchbox', { name: 'Search entries' }).fill('nEVER again');
  await expectEntries(page, [c]);
  await clear();

  await filters.getByRole('combobox', { name: 'Person' }).selectOption({ label: alex.displayName });
  await filters.getByRole('combobox', { name: 'Category' }).selectOption({ label: GOSSIP });
  await expectEntries(page, [c]);
  await expect(page.getByRole('status')).toHaveText('Showing 1 of 3 entries.');

  await clear();
  await expectEntries(page, [c, b, a]);
  await expect(filters.getByRole('button', { name: 'Clear filters' })).toHaveCount(0);
});

test('at phone width the filters fold away behind a toggle that counts them', async ({
  page,
  api,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'only phone width folds the filters');
  const { sam } = await seedThreeEntries(api);
  await signIn(page, api.user);
  const toggle = filtersToggle(page);
  const person = page.getByRole('combobox', { name: 'Person' });

  await expect(person).toBeHidden();
  await toggle.click();
  await person.selectOption({ label: sam.displayName });
  await toggle.click();

  await expect(person).toBeHidden();
  await expect(toggle).toHaveText('Filters (1)');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('button', { name: 'Clear filters' })).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Showing 2 of 3 entries.');
});

test('shows "logged N days later" and "needs details" only where they apply', async ({
  page,
  api,
}) => {
  const person = await api.createPerson(uniqueName('Robin'));
  const late = uniqueName('Late');
  const quick = uniqueName('Quick note');
  const complete = uniqueName('Complete');
  const details = { setting: 'chat', categories: ['distant'] } satisfies Partial<EntryInput>;
  await api.createEntry(person, late, { occurredAt: daysAgo(3, 1).toISOString(), ...details });
  await api.createEntry(person, quick, { occurredAt: new Date().toISOString() });
  await api.createEntry(person, complete, { occurredAt: new Date().toISOString(), ...details });
  await signIn(page, api.user);

  await expect(entryCard(page, late)).toContainText('logged 3 days later');
  await expect(entryCard(page, late)).not.toContainText('needs details');
  await expect(entryCard(page, quick)).toContainText('needs details');
  await expect(entryCard(page, quick)).not.toContainText('later');
  await expect(entryCard(page, complete)).not.toContainText('needs details');
  await expect(entryCard(page, complete)).not.toContainText('later');
});

test('an empty diary links to logging the first entry', async ({ page, api }) => {
  await signIn(page, api.user);
  await expect(page.getByRole('heading', { name: 'No entries yet' })).toBeVisible();
  await page.getByRole('link', { name: 'Log the first one.' }).click();
  await expect(page.getByRole('heading', { name: 'Log an entry' })).toBeVisible();
});

test('delete warns first: cancel keeps the entry, confirm removes it for good', async ({
  page,
  api,
}) => {
  const person = await api.createPerson(uniqueName('Drew'));
  const body = uniqueName('Logged by mistake');
  await api.createEntry(person, body, { occurredAt: new Date().toISOString() });
  await signIn(page, api.user);
  const card = entryCard(page, body);

  await confirmDelete(card, false);
  await expect(card).toBeVisible();

  await confirmDelete(card, true);
  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'No entries yet' })).toBeVisible();
  expect(await api.postCount()).toBe(0);
});

test('markup in entries and names shows as text and never runs', async ({ page, api }) => {
  const name = `<b>Mal</b> ${uniqueName('x')}`;
  const body = '<img src=x onerror=alert(1)><script>alert(2)</script>';
  const person = await api.createPerson(name);
  await api.createEntry(person, body, {
    occurredAt: new Date().toISOString(),
    quotes: ['<a href="javascript:alert(3)">click</a>'],
  });
  let dialogs = 0;
  page.on('dialog', (dialog) => {
    dialogs++;
    return dialog.dismiss();
  });
  await signIn(page, api.user);

  const card = entryCard(page, body);
  await expect(card.getByText(body, { exact: true })).toBeVisible();
  await expect(card.getByText(name, { exact: true })).toBeVisible();
  await card.getByText('More', { exact: true }).click();
  await expect(card).toContainText('<a href="javascript:alert(3)">click</a>');
  await expect(
    page.locator('main img, main script, main b, main a[href^="javascript"]'),
  ).toHaveCount(0);
  expect(dialogs).toBe(0);
});

test('an entry this version cannot read is counted, not shown', async ({ page, api }) => {
  const person = await api.createPerson(uniqueName('Future'));
  const readable = uniqueName('Readable');
  await api.createEntry(person, readable, { occurredAt: new Date().toISOString() });
  await api.createPost(person, uniqueName('From a newer app'), {
    kind: 'entry',
    schemaVersion: 99,
    occurredAt: new Date().toISOString(),
  });
  await signIn(page, api.user);

  await expect(entryCards(page)).toHaveCount(1);
  await expect(entryCard(page, readable)).toBeVisible();
  await expect(
    page.getByText(/1 entry or response couldn’t be read by this version of the app/),
  ).toBeVisible();
});
