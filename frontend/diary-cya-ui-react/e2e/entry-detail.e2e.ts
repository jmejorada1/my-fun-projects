import { uniqueName } from './support/api.ts';
import {
  beforeValue,
  daysAgo,
  earlierVersions,
  entryCard,
  expect,
  openEntry,
  signIn,
  test,
} from './support/fixtures.ts';

test('shows every field, and two earlier versions newest first', async ({ page, api }) => {
  const [person, witness] = await Promise.all([
    api.createPerson(uniqueName('Detail Dana')),
    api.createPerson(uniqueName('Witness Wu'), 'friends'),
  ]);
  const occurredAt = daysAgo(3).toISOString();
  const first = uniqueName('Talked over me');
  const { id } = await api.createEntry(person, first, {
    occurredAt,
    setting: 'meeting',
    severity: 2,
  });
  const second = `${first}, twice`;
  await api.editEntry(id, second, { occurredAt, setting: 'meeting', severity: 2 });
  await api.editEntry(id, second, {
    occurredAt,
    setting: 'meeting',
    severity: 4,
    witnessIds: [witness.id],
    feelings: 'Small',
  });
  await signIn(page, api.user);

  await openEntry(page, second);

  await expect(page.getByRole('heading', { level: 1, name: person.displayName })).toBeVisible();
  await expect(page.getByText('Recorded', { exact: true })).toBeVisible();
  await expect(page.getByText('Last edited', { exact: true })).toBeVisible();
  const card = page.getByRole('article').first();
  await expect(card.getByText(second)).toBeVisible();
  await expect(card.getByText('4/5')).toBeVisible();
  await expect(card.getByText(witness.displayName)).toBeVisible();

  const [newer, older] = [earlierVersions(page).nth(0), earlierVersions(page).nth(1)];
  await expect(earlierVersions(page)).toHaveCount(2);
  await expect(newer.getByRole('heading')).toHaveText('Version 2');
  await expect(newer.getByText('Severity')).toBeVisible();
  await expect(newer.getByText('2/5')).toBeVisible();
  await expect(newer.getByText('Witnesses')).toBeVisible();
  await expect(older.getByRole('heading')).toHaveText('Version 1');
  await expect(older.getByText('What happened')).toBeVisible();
  await expect(beforeValue(older)).toHaveText(`Before ${first}`);
  await expect(older.getByText('Severity')).toHaveCount(0);
});

test('an entry never edited has no history yet', async ({ page, api }) => {
  const person = await api.createPerson(uniqueName('Fresh Fay'));
  const body = uniqueName('Logged once');
  await api.createEntry(person, body, { occurredAt: new Date().toISOString() });
  await signIn(page, api.user);

  await openEntry(page, body);

  await expect(page.getByText(/No edits yet/)).toBeVisible();
  await expect(page.getByText('Last edited', { exact: true })).toHaveCount(0);
});

test('an unknown entry says so', async ({ page, api }) => {
  await signIn(page, api.user);

  await page.goto('/entries/999999999');

  await expect(page.getByRole('heading', { name: 'Entry not found' })).toBeVisible();
  await page.getByRole('link', { name: 'Back to the timeline' }).click();
  await expect(page.getByRole('heading', { name: 'Timeline' })).toBeVisible();
});

test('the timeline marks an edited entry', async ({ page, api }) => {
  const person = await api.createPerson(uniqueName('Badge Bo'));
  const occurredAt = new Date().toISOString();
  const body = uniqueName('Edited once');
  const { id } = await api.createEntry(person, body, { occurredAt });
  await api.editEntry(id, body, { occurredAt, severity: 3 });
  await signIn(page, api.user);

  await expect(entryCard(page, body).getByText('edited', { exact: true })).toBeVisible();
});
