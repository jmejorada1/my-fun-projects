import { readFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import type { Person } from '../src/diary/timeline.ts';
import { uniqueName } from './support/api.ts';
import {
  daysAgo,
  entryCard,
  expect,
  openEntry,
  pickPerson,
  responseCard,
  showFilters,
  signIn,
  test,
} from './support/fixtures.ts';
import { screenshotPng, sha256Hex } from './support/images.ts';

/** Pastes a file as the clipboard does after Ctrl+Shift+Cmd+4. */
async function paste(target: Locator, name: string, bytes: Buffer): Promise<void> {
  await target.evaluate(
    (el, { name, data }) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array(data)], name, { type: 'image/png' }));
      el.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }),
      );
    },
    { name, data: [...bytes] },
  );
}

async function drop(target: Locator, name: string, bytes: Buffer): Promise<void> {
  await target.evaluate(
    (el, { name, data }) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array(data)], name, { type: 'image/png' }));
      el.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true }));
    },
    { name, data: [...bytes] },
  );
}

function toAttach(page: Page): Locator {
  return page.getByRole('list', { name: 'Screenshots to attach' });
}

function entryScreenshots(page: Page): Locator {
  return page.getByRole('list', { name: 'Screenshots of the entry' }).getByRole('listitem');
}

/** Starts a new entry about `person`, with its text filled in. */
async function startEntry(page: Page, person: Person, body: string) {
  await page.getByRole('link', { name: 'Log entry' }).click();
  await pickPerson(page, 'Who did it', person);
  await page.getByLabel('What happened, as facts').fill(body);
}

async function saveEntry(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Save entry' }).click();
  await expect(page.getByRole('heading', { name: 'Timeline' })).toBeVisible();
}

// Phase 7 manual check 1.
test('a pasted screenshot is kept byte for byte: the hash shown is the file’s', async ({
  page,
  api,
}) => {
  const person = await api.createPerson(uniqueName('Shot Sky'));
  const body = uniqueName('Deleted my comment in the PR');
  const png = screenshotPng(1);
  await signIn(page, api.user);
  await startEntry(page, person, body);

  await paste(page.getByLabel('What happened, as facts'), 'image.png', png);
  await expect(toAttach(page)).toContainText('image.png');
  await saveEntry(page);
  await expect(entryCard(page, body)).toContainText('1 screenshot');
  await openEntry(page, body);

  const shot = entryScreenshots(page);
  await expect(shot.getByRole('img', { name: 'Screenshot: image.png' })).toBeVisible();
  await expect(shot.getByRole('code')).toHaveText(sha256Hex(png));

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    shot.getByRole('link', { name: 'Download' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('image.png');
  expect(sha256Hex(await readFile(await download.path()))).toBe(sha256Hex(png));
});

test('screenshots added by the picker and by drag and drop are attached; the timeline counts and filters them', async ({
  page,
  api,
}) => {
  const person = await api.createPerson(uniqueName('Shot Sol'));
  const body = uniqueName('Talked over me twice');
  const plain = uniqueName('Nothing to show here');
  await api.createEntry(person, plain, { occurredAt: daysAgo(2).toISOString() });
  await signIn(page, api.user);
  await startEntry(page, person, body);

  await page.getByLabel('Choose screenshots').setInputFiles({
    name: 'chosen.png',
    mimeType: 'image/png',
    buffer: screenshotPng(2),
  });
  await expect(toAttach(page)).toContainText('chosen.png');
  await drop(page.getByText(/^Paste, drop or choose/), 'dropped.png', screenshotPng(3));
  await expect(toAttach(page)).toContainText('dropped.png');
  await expect(page.getByText('8 more can be attached.')).toBeVisible();
  await saveEntry(page);

  await expect(entryCard(page, body)).toContainText('2 screenshots');
  await showFilters(page);
  await page.getByLabel('Screenshots').selectOption({ label: 'With screenshots' });
  await expect(entryCard(page, body)).toBeVisible();
  await expect(entryCard(page, plain)).toHaveCount(0);

  await openEntry(page, body);
  await expect(entryScreenshots(page)).toHaveCount(2);
  await expect(entryScreenshots(page).first()).toContainText('chosen.png');
});

// Phase 7 manual check 2, in the UI.
test('an SVG and a text file named .png are refused, and an 11th screenshot can’t be added', async ({
  page,
  api,
}) => {
  const person = await api.createPerson(uniqueName('Shot Sid'));
  const full = uniqueName('Ten screenshots already');
  const { id } = await api.createEntry(person, full, { occurredAt: daysAgo(1).toISOString() });
  for (let i = 0; i < 10; i++) {
    await api.attach(id, `shot-${i}.png`, screenshotPng(10 + i));
  }
  await signIn(page, api.user);
  await page.getByRole('link', { name: 'Log entry' }).click();

  await page.getByLabel('Choose screenshots').setInputFiles([
    {
      name: 'logo.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      ),
    },
    { name: 'notes.png', mimeType: 'image/png', buffer: Buffer.from('just some text') },
  ]);
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('logo.svg isn’t a PNG, JPEG or WebP image.');
  await expect(alert).toContainText('notes.png isn’t a PNG, JPEG or WebP image.');
  await expect(toAttach(page)).toHaveCount(0);

  await page.goto(`/entries/${id}/edit`);
  await expect(page.getByText(/10 already attached\./)).toBeVisible();
  await expect(page.getByText('No more can be attached.')).toBeVisible();
  await expect(page.getByLabel('Choose screenshots')).toBeDisabled();
  await paste(page.getByLabel('What happened, as facts'), 'eleventh.png', screenshotPng(99));
  await expect(page.getByRole('alert')).toContainText(
    'eleventh.png wasn’t added: 10 screenshots is the most one post can have.',
  );
});

// Phase 7 manual check 2, at the API: it refuses them even if a client doesn't.
test('the API refuses an SVG, a text file named .png and an 11th file', async ({ api }) => {
  const person = await api.createPerson(uniqueName('Shot Sue'));
  const { id } = await api.createEntry(person, 'API limits', {
    occurredAt: daysAgo(1).toISOString(),
  });
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>');

  expect((await api.upload(id, 'logo.svg', svg, 'image/svg+xml')).status()).toBe(415);
  expect((await api.upload(id, 'notes.png', Buffer.from('text'), 'image/png')).status()).toBe(415);
  for (let i = 0; i < 10; i++) {
    await api.attach(id, `shot-${i}.png`, screenshotPng(20 + i));
  }
  const eleventh = await api.upload(id, 'eleventh.png', screenshotPng(30), 'image/png');
  expect(eleventh.status()).toBe(409);
  expect(await api.attachmentIds(id)).toHaveLength(10);
});

// Phase 7 manual check 3: the headers dev tools would show.
test('a screenshot is served with nosniff, no-store and its stored type', async ({ page, api }) => {
  const person = await api.createPerson(uniqueName('Shot Sam'));
  const body = uniqueName('Headers check');
  const { id } = await api.createEntry(person, body, { occurredAt: daysAgo(1).toISOString() });
  // Named like an SVG on purpose: the type served comes from the bytes, not the name.
  await api.attach(id, 'renamed.svg', screenshotPng(4), 'image/svg+xml');
  await signIn(page, api.user);

  const served = page.waitForResponse((r) => /\/attachments\/\d+\/content$/.test(r.url()));
  await page.goto(`/entries/${id}`);
  const headers = await (await served).allHeaders();

  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['cache-control']).toBe('no-store');
  expect(headers['content-type']).toBe('image/png');
  expect(headers['content-disposition']).toMatch(/^inline; filename="renamed.svg"/);
  await expect(entryScreenshots(page).getByRole('img')).toBeVisible();
});

test('a failed upload keeps the entry, and the retry attaches only the screenshot', async ({
  page,
  api,
}) => {
  const person = await api.createPerson(uniqueName('Shot Sal'));
  const body = uniqueName('Upload fails once');
  await signIn(page, api.user);
  await startEntry(page, person, body);
  await page.getByLabel('Choose screenshots').setInputFiles({
    name: 'proof.png',
    mimeType: 'image/png',
    buffer: screenshotPng(5),
  });
  await expect(toAttach(page)).toContainText('proof.png');
  let failures = 0;
  await page.route('**/posts/*/attachments', (route) =>
    failures++ === 0
      ? route.fulfill({ status: 503, json: { detail: 'Database busy' } })
      : route.continue(),
  );

  await page.getByRole('button', { name: 'Save entry' }).click();

  await expect(page.getByRole('heading', { name: 'Entry saved' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveText(
    'The entry is saved, but 1 screenshot isn’t: Database busy',
  );
  await page.getByRole('button', { name: 'Retry uploading the screenshot' }).click();
  await expect(page.getByRole('heading', { name: 'Timeline' })).toBeVisible();
  await expect(entryCard(page, body)).toHaveCount(1);
  await expect(entryCard(page, body)).toContainText('1 screenshot');
  expect(await api.postCount()).toBe(1);
});

test('a screenshot is removed from the entry page after the warning', async ({ page, api }) => {
  const person = await api.createPerson(uniqueName('Shot Sue'));
  const body = uniqueName('Pasted the wrong one');
  const { id } = await api.createEntry(person, body, { occurredAt: daysAgo(1).toISOString() });
  await api.attach(id, 'wrong.png', screenshotPng(6));
  await api.attach(id, 'right.png', screenshotPng(7));
  await signIn(page, api.user);
  await openEntry(page, body);

  await page.getByRole('button', { name: 'Remove screenshot: wrong.png' }).click();
  await page
    .getByRole('alertdialog', { name: 'Remove this screenshot?' })
    .getByRole('button', { name: 'Remove screenshot' })
    .click();

  await expect(entryScreenshots(page)).toHaveCount(1);
  await expect(entryScreenshots(page)).toContainText('right.png');
  expect(await api.attachmentIds(id)).toHaveLength(1);
});

test('a response’s screenshots show on its card', async ({ page, api }) => {
  const person = await api.createPerson(uniqueName('Shot Sky'));
  const body = uniqueName('Escalated it');
  await api.createEntry(person, body, { occurredAt: daysAgo(1).toISOString() });
  await signIn(page, api.user);
  await openEntry(page, body);

  await page.getByRole('link', { name: 'Add response' }).click();
  await page.getByLabel('What I did or said, as facts').fill('Emailed HR the thread');
  await page.getByLabel('Choose screenshots').setInputFiles({
    name: 'email.png',
    mimeType: 'image/png',
    buffer: screenshotPng(8),
  });
  await expect(toAttach(page)).toContainText('email.png');
  await page.getByRole('button', { name: 'Save response' }).click();

  const card = responseCard(page, 'Emailed HR the thread');
  await expect(card.getByRole('img', { name: 'Screenshot: email.png' })).toBeVisible();
  await expect(card.getByRole('code')).toHaveText(sha256Hex(screenshotPng(8)));
});
