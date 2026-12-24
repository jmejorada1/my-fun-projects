import type { Locator, Page } from '@playwright/test';
import { uniqueName } from './support/api.ts';
import {
  beforeValue,
  daysAgo,
  entryCard,
  expect,
  openEntry,
  pickPerson,
  responseCard,
  responseCards,
  showFilters,
  signIn,
  tagBox,
  test,
} from './support/fixtures.ts';

async function addResponse(page: Page, fill: () => Promise<void>): Promise<void> {
  await page.getByRole('link', { name: 'Add response' }).click();
  await expect(page.getByRole('heading', { name: 'Add a response' })).toBeVisible();
  await fill();
  await page.getByRole('button', { name: 'Save response' }).click();
  await expect(page.getByRole('heading', { name: 'My responses' })).toBeVisible();
}

async function addTag(page: Page, tag: string, group: string, isNew = false): Promise<void> {
  await page.getByLabel('New tag').fill(tag);
  if (isNew) {
    await page.getByLabel('Its group').selectOption({ label: 'New group…' });
    await page.getByLabel('New group name').fill(group);
  } else {
    await page.getByLabel('Its group').selectOption({ label: group });
  }
  await page.getByRole('button', { name: 'Add tag' }).click();
}

/** Opens a response's history, which starts folded. */
async function openHistory(card: Locator): Promise<Locator> {
  await card.getByText(/^History: /).click();
  return card
    .getByRole('list', { name: 'Earlier versions of this response, newest first' })
    .getByRole('listitem');
}

async function backgroundOf(chip: Locator): Promise<string> {
  return chip.evaluate((li) => getComputedStyle(li.firstElementChild!).backgroundColor);
}

// Phase 6 manual check 1.
test('three responses: the timeline shows the status and each tag in its group’s color', async ({
  page,
  api,
}) => {
  const person = await api.createPerson(uniqueName('Resp Rae'));
  const body = uniqueName('Talked over me in planning');
  await api.createEntry(person, body, { occurredAt: daysAgo(1).toISOString() });
  await signIn(page, api.user);
  await openEntry(page, body);

  await addResponse(page, async () => {
    await page.getByLabel('What I did or said, as facts').fill('Snapped back at them');
    await tagBox(page, 'anger').check();
  });
  await addResponse(page, async () => {
    await page.getByLabel('What I did or said, as facts').fill('Left the meeting early');
    await addTag(page, 'Walked out', 'Avoiding it', true);
    await expect(
      page
        .getByRole('group', { name: /avoiding-it/ })
        .getByRole('checkbox', { name: 'walked-out' }),
    ).toBeChecked();
  });
  await addResponse(page, async () => {
    await page.getByLabel('What I did or said, as facts').fill('Reported it to HR');
    await tagBox(page, 'honesty').check();
    await page.getByLabel('Status').selectOption({ label: 'Reported' });
    await page.getByLabel('Reported or escalated to').fill('Priya in HR');
  });

  await expect(responseCards(page)).toHaveCount(3);
  await expect(responseCard(page, 'Reported it to HR')).toContainText('Priya in HR');
  await page.getByRole('link', { name: '← Timeline' }).click();

  const card = entryCard(page, body);
  await expect(card.getByText('reported', { exact: true })).toBeVisible();
  await expect(card.getByText('3 responses')).toBeVisible();
  const chips = card.getByRole('list', { name: 'Tags on my responses' }).getByRole('listitem');
  await expect(chips).toHaveText([
    '−anger, Negative group',
    'walked-out, avoiding-it group',
    '+honesty, Positive group',
  ]);
  const colors = await Promise.all([0, 1, 2].map((i) => backgroundOf(chips.nth(i))));
  expect(new Set(colors).size, `chip colors ${colors.join(', ')}`).toBe(3);
});

// Phase 6 manual checks 2 and 4.
test('adding an outcome and a note to a response keeps the version without them', async ({
  page,
  api,
}) => {
  const person = await api.createPerson(uniqueName('Out Oz'));
  const body = uniqueName('Blamed me for the outage');
  const { id } = await api.createEntry(person, body, { occurredAt: daysAgo(2).toISOString() });
  const { id: responseId } = await api.createResponse(id, 'Snapped back', {
    occurredAt: daysAgo(2).toISOString(),
    tags: ['anger'],
  });
  await signIn(page, api.user);
  await openEntry(page, body);
  const card = responseCard(page, 'Snapped back');
  await expect(card.getByText(/^History: /)).toHaveCount(0);

  await card.getByRole('link', { name: /^Edit response/ }).click();
  await expect(page.getByRole('heading', { name: 'Edit response' })).toBeVisible();
  await expect(tagBox(page, 'anger')).toBeChecked();
  await page.getByRole('radio', { name: 'Made it worse' }).check();
  await page.getByLabel('What I’d do differently next time').fill('Wait a day, then ask.');
  await page.getByRole('button', { name: 'Save changes' }).click();

  const saved = responseCard(page, 'Snapped back');
  // The first match is the card's own fields; its folded history repeats them.
  await expect(saved.getByText('Made it worse', { exact: true }).first()).toBeVisible();
  await expect(saved.getByText('Wait a day, then ask.', { exact: true }).first()).toBeVisible();
  await expect(saved.getByText('edited', { exact: true })).toBeVisible();
  const versions = await openHistory(saved);
  await expect(versions).toHaveCount(1);
  await expect(versions.first().getByRole('heading')).toHaveText('Version 1');
  await expect(beforeValue(versions.first())).toHaveText('Before Not set');
  await expect(versions.first().getByText('Outcome')).toBeVisible();
  await expect(versions.first().getByText('Next time')).toBeVisible();
  expect(await api.revisionCount(responseId)).toBe(1);
});

// Phase 6 manual check 3.
test('a tag used before suggests the group it was saved with', async ({ page, api }) => {
  const person = await api.createPerson(uniqueName('Sug Sid'));
  const body = uniqueName('Skipped my review again');
  const { id } = await api.createEntry(person, body, { occurredAt: daysAgo(3).toISOString() });
  await api.createResponse(id, 'Left early', {
    occurredAt: daysAgo(3).toISOString(),
    tags: ['walked-out'],
    tagGroups: { 'walked-out': 'avoiding-it' },
  });
  await signIn(page, api.user);
  await openEntry(page, body);
  await page.getByRole('link', { name: 'Add response' }).click();

  await expect(
    page.getByRole('group', { name: /avoiding-it/ }).getByRole('checkbox', { name: 'walked-out' }),
  ).not.toBeChecked();
  await page.getByLabel('New tag').fill('Walked out');

  await expect(page.getByLabel('Its group')).toHaveValue('avoiding-it');
});

// Phase 6 manual check 5.
test('logging a new entry about the same person shows earlier lessons', async ({ page, api }) => {
  const [person, stranger] = await Promise.all([
    api.createPerson(uniqueName('Les Lou')),
    api.createPerson(uniqueName('New Nia')),
  ]);
  const { id } = await api.createEntry(person, uniqueName('Mocked my idea'), {
    occurredAt: daysAgo(5).toISOString(),
  });
  await api.createResponse(id, 'Snapped back', {
    occurredAt: daysAgo(5).toISOString(),
    tags: ['anger'],
    outcome: 'made-worse',
    nextTime: 'Ask what they meant before answering.',
  });
  await signIn(page, api.user);
  await page.getByRole('link', { name: 'Log entry' }).click();

  await pickPerson(page, 'Who did it', stranger);
  await expect(page.getByText(/Lessons from earlier incidents/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Change', exact: true }).click();
  await pickPerson(page, 'Who did it', person);
  await page.getByText(`Lessons from earlier incidents with ${person.displayName} (1)`).click();

  const lessons = page.getByRole('list', { name: 'Lessons, newest first' }).getByRole('listitem');
  await expect(lessons).toHaveCount(1);
  await expect(lessons.first()).toContainText('Made it worse');
  await expect(lessons.first()).toContainText('Next time: Ask what they meant before answering.');
  await expect(lessons.first()).toContainText('What I did: Snapped back');
});

test('"My response" is saved as the new entry’s first response', async ({ page, api }) => {
  const person = await api.createPerson(uniqueName('First Fin'));
  const body = uniqueName('Cut me off mid-sentence');
  await signIn(page, api.user);
  await page.getByRole('link', { name: 'Log entry' }).click();
  await pickPerson(page, 'Who did it', person);
  await page.getByLabel('What happened, as facts').fill(body);
  await page.getByText('My response', { exact: true }).click();
  await page.getByLabel('What I did or said', { exact: true }).fill('Finished my point calmly');
  await tagBox(page, 'patience').check();
  await page.getByRole('button', { name: 'Save entry' }).click();
  await expect(page.getByRole('heading', { name: 'Timeline' })).toBeVisible();

  await expect(entryCard(page, body).getByText('1 response')).toBeVisible();
  await openEntry(page, body);
  const card = responseCard(page, 'Finished my point calmly');
  await expect(card.getByRole('list', { name: 'Tags' })).toHaveText('+patience, Positive group');
});

test('the response tag, outcome and status filters combine with the others', async ({
  page,
  api,
}) => {
  const [alex, sam] = await Promise.all([
    api.createPerson(uniqueName('Filt Alex')),
    api.createPerson(uniqueName('Filt Sam'), 'family'),
  ]);
  const occurredAt = daysAgo(1).toISOString();
  const angry = await api.createEntry(alex, uniqueName('Angry one'), { occurredAt });
  const calm = await api.createEntry(sam, uniqueName('Calm one'), { occurredAt });
  const open = uniqueName('Open one');
  await api.createEntry(alex, open, { occurredAt });
  await api.createResponse(angry.id, 'Shouted', {
    occurredAt,
    tags: ['anger'],
    outcome: 'made-worse',
    status: 'escalated',
  });
  await api.createResponse(calm.id, 'Listened', {
    occurredAt,
    tags: ['patience'],
    outcome: 'helped',
  });
  await signIn(page, api.user);
  await showFilters(page);
  const cards = page.getByRole('article');
  await expect(cards).toHaveCount(3);

  await page.getByLabel('Response tag').selectOption('anger');
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText('escalated');

  await page.getByLabel('Response tag').selectOption({ label: 'Any response tag' });
  await page.getByLabel('Outcome').selectOption({ label: 'Helped' });
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText('+patience');

  await page.getByLabel('Outcome').selectOption({ label: 'Any outcome' });
  await page.getByLabel('Status').selectOption({ label: 'Open' });
  await expect(cards).toHaveCount(2);
  await page.getByLabel('Person').selectOption({ label: alex.displayName });
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText(open);
});
