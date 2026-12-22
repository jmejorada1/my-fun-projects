import { uniqueName } from './support/api.ts';
import { expect, signIn, test } from './support/fixtures.ts';

test('an unknown username switches to registering, and registering lands on the timeline', async ({
  page,
}) => {
  const username = uniqueName('new').replace(' ', '-');
  await page.goto('/login');
  await page.getByLabel('Username').fill(username);
  await page.getByRole('button', { name: 'Sign in' }).click();

  await expect(page.getByText(`No account is called “${username}” yet.`)).toBeVisible();
  await page.getByLabel('Email').fill(`${username}@example.com`);
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(page.getByRole('heading', { name: 'Timeline' })).toBeVisible();
  await expect(page.getByRole('banner')).toContainText(username);
});

test('an existing user signs in', async ({ page, api }) => {
  await signIn(page, api.user);
  await expect(page.getByRole('banner')).toContainText(api.user.username);
});

test('registering with an email that is taken shows the API message', async ({ page, api }) => {
  await page.goto('/login');
  await page.getByLabel('Username').fill(uniqueName('other').replace(' ', '-'));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByLabel('Email').fill(api.user.email);
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(page.getByRole('alert')).toContainText('conflicts with an existing');
  await expect(page).toHaveURL(/\/login$/);
});

test('a blank username and a bad email show field errors', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText(/Enter a username of up to \d+ characters\./)).toBeVisible();

  await page.getByLabel('Username').fill(uniqueName('new').replace(' ', '-'));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByLabel('Email').fill('not-an-email');
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(page.getByText('Enter a valid email address.')).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
});

test('logging out returns to login and stays logged out after a reload', async ({ page, api }) => {
  await signIn(page, api.user);
  await page.getByRole('button', { name: 'Log out' }).click();

  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
});

test('a screen behind login sends a logged-out user to login', async ({ page }) => {
  await page.goto('/entries/new');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByLabel('Username')).toBeVisible();
});
