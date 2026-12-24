import type { Page } from '@playwright/test';
import { uniqueName } from './support/api.ts';
import {
  beforeValue,
  dateTimeInput,
  daysAgo,
  earlierVersions,
  entryCard,
  expect,
  openEntry,
  pickPerson,
  signIn,
  test,
} from './support/fixtures.ts';

async function openLogEntry(page: Page): Promise<void> {
  await page.getByRole('link', { name: 'Log entry' }).click();
  await expect(page.getByRole('heading', { name: 'Log an entry' })).toBeVisible();
}

async function addPersonInline(page: Page, name: string, context: string): Promise<void> {
  await page.getByLabel('Who did it').fill(name);
  await page.getByLabel(`Context for ${name}`).selectOption({ label: context });
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText(`${name} · ${context}`)).toBeVisible();
}

async function save(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Save entry' }).click();
  await expect(page.getByRole('heading', { name: 'Timeline' })).toBeVisible();
}

test('saves an entry with only the three required fields', async ({ page, api }) => {
  const person = await api.createPerson(uniqueName('Alex'));
  const body = uniqueName('Talked over me in standup');
  await signIn(page, api.user);
  await openLogEntry(page);

  await pickPerson(page, 'Who did it', person);
  await page.getByLabel('What happened, as facts').fill(body);
  await save(page);

  const card = entryCard(page, body);
  await expect(card).toContainText(person.displayName);
  await expect(card).toContainText('needs details');
  await expect(card).not.toContainText('later');
});

test('saves a full entry back-dated two days', async ({ page, api }) => {
  const [person, teller, involved, witness] = await Promise.all([
    api.createPerson(uniqueName('Pat')),
    api.createPerson(uniqueName('Teller')),
    api.createPerson(uniqueName('Involved')),
    api.createPerson(uniqueName('Witness')),
  ]);
  const body = uniqueName('Took credit for my design');
  await signIn(page, api.user);
  await openLogEntry(page);

  await pickPerson(page, 'Who did it', person);
  await page.getByLabel('What happened, as facts').fill(body);
  await page.getByLabel('When it happened').fill(dateTimeInput(daysAgo(2, 1)));

  await page.getByText('More details', { exact: true }).click();
  await page.getByLabel('Setting').selectOption({ label: 'Meeting' });
  await page.getByLabel('Hostile, aggressive or demeaning').check();
  await page.getByRole('radiogroup', { name: 'Severity' }).getByLabel('3', { exact: true }).check();
  await page.getByLabel('How I know').selectOption({ label: 'Secondhand: someone told me' });
  await pickPerson(page, 'Who told me', teller);
  await pickPerson(page, 'Others involved', involved);
  await pickPerson(page, 'Witnesses', witness);
  await page.getByLabel('Exact words, one quote per line').fill('That was my idea\nMoving on');
  await page
    .getByRole('radiogroup', { name: /actionable or positive feedback/ })
    .getByLabel('Yes')
    .check();
  await page.getByText('Effect on me', { exact: true }).click();
  await page.getByLabel('Impact on my work, career or wellbeing').fill('Lost the promotion case');
  await page.getByLabel('How it made me feel').fill('Invisible');
  await save(page);

  const card = entryCard(page, body);
  await expect(card).toContainText('logged 2 days later');
  await expect(card).toContainText('Meeting');
  await expect(card).toContainText('Hostile, aggressive or demeaning');
  await expect(card).toContainText('Severity 3/5');
  await expect(card).not.toContainText('needs details');

  await card.getByText('More', { exact: true }).click();
  await expect(card).toContainText(`told by ${teller.displayName}`);
  await expect(card).toContainText(involved.displayName);
  await expect(card).toContainText(witness.displayName);
  await expect(card).toContainText('“That was my idea”');
  await expect(card).toContainText('“Moving on”');
  await expect(card).toContainText('Lost the promotion case');
  await expect(card).toContainText('Invisible');
});

test('adds a person inline, and asks for their context first', async ({ page, api }) => {
  const name = uniqueName('Casey');
  const body = uniqueName('Skipped me in the rota');
  await signIn(page, api.user);
  await openLogEntry(page);

  await page.getByLabel('Who did it').fill(name);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Pick a context for the new person.');

  await addPersonInline(page, name, 'Family');
  await page.getByLabel('What happened, as facts').fill(body);
  await save(page);

  const card = entryCard(page, body);
  await expect(card).toContainText(name);
  await expect(card).toContainText('Family');
});

test('two people whose names slug the same both save, the second as -2', async ({ page, api }) => {
  const suffix = Math.random().toString(36).slice(2, 8);
  const first = `Jordan Lee ${suffix}`;
  const second = `Jordan-Lee ${suffix}`;
  await signIn(page, api.user);
  await openLogEntry(page);

  await addPersonInline(page, first, 'Work');
  await page.getByRole('button', { name: 'Change' }).click();
  await addPersonInline(page, second, 'Work');
  await page.getByLabel('What happened, as facts').fill(uniqueName('Same slug'));
  await save(page);

  const slug = `jordan-lee-${suffix}`;
  expect((await api.personNames(suffix)).sort()).toEqual([slug, `${slug}-2`]);
});

test('missing required fields show errors and nothing saves', async ({ page, api }) => {
  await signIn(page, api.user);
  await openLogEntry(page);

  await page.getByLabel('When it happened').fill('');
  await page.getByRole('button', { name: 'Save entry' }).click();

  await expect(page.getByText('Pick the person this entry is about.')).toBeVisible();
  await expect(page.getByText('Describe what happened.')).toBeVisible();
  await expect(page.getByText('Enter when it happened.')).toBeVisible();
  await expect(page).toHaveURL(/\/entries\/new$/);
  expect(await api.postCount()).toBe(0);
});

test('edits an entry and keeps the earlier version', async ({ page, api }) => {
  const person = await api.createPerson(uniqueName('Edit Eli'));
  const body = uniqueName('Ignored my question');
  const { id } = await api.createEntry(person, body, {
    occurredAt: daysAgo(1).toISOString(),
    severity: 2,
  });
  await signIn(page, api.user);
  await openEntry(page, body);
  await page.getByRole('link', { name: 'Edit entry' }).click();
  await expect(page.getByRole('heading', { name: 'Edit entry' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Change', exact: true })).toHaveCount(0);

  const edited = `${body}, in front of everyone`;
  await page.getByLabel('What happened, as facts').fill(edited);
  await page.getByRole('radiogroup', { name: 'Severity' }).getByLabel('4', { exact: true }).check();
  await page.getByRole('button', { name: 'Save changes' }).click();

  await expect(page.getByRole('heading', { name: 'History' })).toBeVisible();
  await expect(page.getByRole('article').first().getByText(edited)).toBeVisible();
  await expect(earlierVersions(page)).toHaveCount(1);
  const version = earlierVersions(page).first();
  await expect(beforeValue(version)).toHaveText(`Before ${body}`);
  await expect(version.getByText('2/5')).toBeVisible();
  await expect(version.getByText('4/5')).toBeVisible();
  expect(await api.revisionCount(id)).toBe(1);
});

test('saving an edit without changes records no new version', async ({ page, api }) => {
  const person = await api.createPerson(uniqueName('Same Sol'));
  const body = uniqueName('Nothing to change');
  // Seconds and a UTC offset, which the minute-precision input can't show.
  const { id } = await api.createEntry(person, body, {
    occurredAt: daysAgo(2, 5).toISOString(),
    setting: 'email',
    categories: ['overlooked'],
    quotes: ['Not now.'],
    impact: 'Waited a week',
  });
  await signIn(page, api.user);
  await page.goto(`/entries/${id}/edit`);
  await expect(page.getByLabel('What happened, as facts')).toHaveValue(body);

  await page.getByRole('button', { name: 'Save changes' }).click();

  await expect(page.getByText(/No edits yet/)).toBeVisible();
  expect(await api.revisionCount(id)).toBe(0);
});

async function editThroughForm(page: Page, change: () => Promise<void>): Promise<void> {
  await page.getByRole('link', { name: 'Edit entry' }).click();
  await expect(page.getByRole('heading', { name: 'Edit entry' })).toBeVisible();
  await change();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('heading', { name: 'History' })).toBeVisible();
}

// Phase 5 manual check 1.
test('two edits through the form leave two earlier versions, newest first', async ({
  page,
  api,
}) => {
  const person = await api.createPerson(uniqueName('Twice Tam'));
  const body = uniqueName('Skipped my demo');
  const { id } = await api.createEntry(person, body, { occurredAt: daysAgo(1).toISOString() });
  await signIn(page, api.user);
  await openEntry(page, body);

  const edited = `${body} without telling me`;
  await editThroughForm(page, () => page.getByLabel('What happened, as facts').fill(edited));
  await editThroughForm(page, async () => {
    await page.getByText('More details', { exact: true }).click();
    await page
      .getByRole('radiogroup', { name: 'Severity' })
      .getByLabel('3', { exact: true })
      .check();
  });

  await expect(earlierVersions(page)).toHaveCount(2);
  const [newer, older] = [earlierVersions(page).nth(0), earlierVersions(page).nth(1)];
  await expect(newer.getByRole('heading')).toHaveText('Version 2');
  await expect(newer.getByText('Severity')).toBeVisible();
  await expect(beforeValue(newer)).toHaveText('Before Not set');
  await expect(older.getByRole('heading')).toHaveText('Version 1');
  await expect(beforeValue(older)).toHaveText(`Before ${body}`);
  expect(await api.revisionCount(id)).toBe(2);
});

// Phase 5 manual check 4: Phase 4 saved only the fields it had, at revision 1.
test('an entry saved before editing existed opens and edits normally', async ({ page, api }) => {
  const person = await api.createPerson(uniqueName('Old Ola'));
  const body = uniqueName('Logged in Phase 4');
  const { id } = await api.createPost(person, body, {
    schemaVersion: 1,
    kind: 'entry',
    occurredAt: daysAgo(10).toISOString(),
  });
  await signIn(page, api.user);
  await openEntry(page, body);
  await expect(page.getByText(/No edits yet/)).toBeVisible();

  const edited = `${body}, and again`;
  await editThroughForm(page, () => page.getByLabel('What happened, as facts').fill(edited));

  await expect(page.getByRole('article').first().getByText(edited)).toBeVisible();
  await expect(earlierVersions(page)).toHaveCount(1);
  await expect(beforeValue(earlierVersions(page).first())).toHaveText(`Before ${body}`);
  expect(await api.revisionCount(id)).toBe(1);
});
