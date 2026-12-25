import type { Page, TestInfo } from '@playwright/test';
import { type DiaryApi, uniqueName } from './support/api.ts';
import { daysAgo, expect, openEntry, pickPerson, signIn, test } from './support/fixtures.ts';
import {
  COLOR_SCHEMES,
  captureScreen,
  expectNoHorizontalScroll,
  reportAccessibility,
} from './support/screens.ts';
import { screenshotPng } from './support/images.ts';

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
  const person = await api.createPerson(uniqueName('Alex Rivera'));
  const { id } = await api.createEntry(person, 'Took credit for my design.', {
    occurredAt: daysAgo(9).toISOString(),
  });
  await api.createResponse(id, 'Corrected it in the meeting, sharply.', {
    occurredAt: daysAgo(9).toISOString(),
    tags: ['anger', 'honesty'],
    outcome: 'no-change',
    nextTime: 'Send a short recap with the design history instead.',
  });
  await signIn(page, api.user);
  await page.goto('/entries/new');
  await pickPerson(page, 'Who did it', person);
  await page.getByText(/^Lessons from earlier incidents/).click();
  await page.getByText('More details', { exact: true }).click();
  await page.getByText('Effect on me', { exact: true }).click();
  await page.getByText('My response', { exact: true }).click();
  await expect(page.getByLabel('How it made me feel')).toBeVisible();
  await expect(page.getByLabel('New tag')).toBeVisible();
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

test('entry detail screen, with responses', async ({ page, api }, testInfo) => {
  const person = await api.createPerson(uniqueName('Alex Rivera'));
  const occurredAt = daysAgo(4, 2).toISOString();
  const body = 'Dismissed my estimate in planning and gave the work to someone else.';
  const { id } = await api.createEntry(person, body, {
    occurredAt,
    setting: 'meeting',
    categories: ['devalued', 'overlooked'],
    severity: 3,
  });
  await api.createResponse(id, 'Said nothing in the meeting.', {
    occurredAt,
    tags: ['avoidance', 'fear'],
    outcome: 'no-change',
  });
  const reported = {
    occurredAt: daysAgo(2).toISOString(),
    tags: ['honesty', 'stayed-calm'],
    tagGroups: { 'stayed-calm': 'self-control' },
    status: 'reported' as const,
    reportedTo: 'My manager',
  };
  const text = 'Raised it with my manager in our 1:1.';
  const { id: later } = await api.createResponse(id, text, reported);
  await api.editResponse(later, text, { ...reported, outcome: 'helped' });
  await api.editResponse(later, text, {
    ...reported,
    outcome: 'helped',
    nextTime: 'Bring the estimate’s numbers to the meeting itself.',
  });
  await signIn(page, api.user);
  await openEntry(page, body);
  await page.getByText(/^History: /).click();
  await expect(page.getByRole('heading', { name: 'Version 2', level: 4 })).toBeVisible();
  await checkScreen(page, testInfo, 'entry-detail-responses');
});

test('add response screen', async ({ page, api }, testInfo) => {
  const person = await api.createPerson(uniqueName('Alex Rivera'));
  const { id } = await api.createEntry(person, 'Interrupted me three times.', {
    occurredAt: daysAgo(1).toISOString(),
  });
  await signIn(page, api.user);
  await page.goto(`/entries/${id}/responses/new`);
  await page.getByRole('checkbox', { name: 'patience', exact: true }).check();
  await page.getByLabel('Status').selectOption({ label: 'Escalated' });
  await page.getByLabel('Its group').selectOption({ label: 'New group…' });
  await expect(page.getByLabel('Reported or escalated to')).toBeVisible();
  await checkScreen(page, testInfo, 'add-response');
});

test('entry detail screen, with screenshots', async ({ page, api }, testInfo) => {
  const person = await api.createPerson(uniqueName('Alex Rivera'));
  const body = 'Deleted my review comments from the pull request.';
  const occurredAt = daysAgo(1).toISOString();
  const { id } = await api.createEntry(person, body, { occurredAt });
  await api.attach(id, 'Screenshot 2026-12-23 at 10.14.02.png', screenshotPng(1));
  await api.attach(id, 'review-history.png', screenshotPng(2, 1280, 720));
  const { id: response } = await api.createResponse(id, 'Asked about it in the team channel.', {
    occurredAt,
    tags: ['honesty'],
  });
  await api.attach(response, 'channel.png', screenshotPng(3, 390, 844));
  await signIn(page, api.user);
  await openEntry(page, body);
  await expect(page.getByRole('img', { name: /^Screenshot: / })).toHaveCount(3);
  await checkScreen(page, testInfo, 'entry-detail-screenshots');
});

test('log entry screen, with screenshots picked and one refused', async ({
  page,
  api,
}, testInfo) => {
  const person = await api.createPerson(uniqueName('Alex Rivera'));
  await signIn(page, api.user);
  await page.goto('/entries/new');
  await pickPerson(page, 'Who did it', person);
  await page.getByLabel('Choose screenshots').setInputFiles([
    {
      name: 'Screenshot 2026-12-23 at 10.14.02.png',
      mimeType: 'image/png',
      buffer: screenshotPng(4),
    },
    { name: 'chat.png', mimeType: 'image/png', buffer: screenshotPng(5, 390, 844) },
    { name: 'logo.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg/>') },
  ]);
  await expect(
    page.getByRole('list', { name: 'Screenshots to attach' }).getByRole('listitem'),
  ).toHaveCount(2);
  await expect(page.getByRole('alert')).toContainText('logo.svg');
  await checkScreen(page, testInfo, 'log-entry-screenshots');
});
