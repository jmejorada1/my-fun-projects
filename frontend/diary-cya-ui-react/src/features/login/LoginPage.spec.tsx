import { render, screen } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useNavigationType } from 'react-router';
import { describe, expect, it } from 'vitest';
import { getCurrentUser } from '../../core/session';
import { fetchCall, jsonResponse, stubFetch } from '../../test/fetch';
import { ALICE } from '../../test/fixtures';
import { LoginPage } from './LoginPage';

const USERNAME_ERROR = 'Enter a username of up to 64 characters.';
const EMAIL_ERROR = 'Enter a valid email address.';

const notFound = () => jsonResponse({ detail: 'User not found' }, 404);

function HomePage() {
  return <p>Home page ({useNavigationType()})</p>;
}

function renderLogin() {
  render(
    <MemoryRouter initialEntries={['/login']}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<HomePage />} />
      </Routes>
    </MemoryRouter>,
  );
  return userEvent.setup();
}

const usernameInput = () => screen.getByLabelText('Username');
const emailInput = () => screen.getByLabelText('Email');
const button = (name: string) => screen.getByRole('button', { name });

/** Signs in as an unknown "alice", so the form switches to registering. */
async function reachRegistration(user: UserEvent) {
  await user.type(usernameInput(), 'alice');
  await user.click(button('Sign in'));
  await screen.findByLabelText('Email');
}

describe('LoginPage', () => {
  it('shows no field errors before the first submit', () => {
    renderLogin();

    expect(screen.queryByText(USERNAME_ERROR)).not.toBeInTheDocument();
    expect(usernameInput()).toHaveAttribute('aria-invalid', 'false');
  });

  it('logs in an existing user and replaces the login page with home', async () => {
    const fetchMock = stubFetch(jsonResponse(ALICE));
    const user = renderLogin();

    await user.type(usernameInput(), '  alice  ');
    await user.click(button('Sign in'));

    expect(await screen.findByText('Home page (REPLACE)')).toBeInTheDocument();
    expect(getCurrentUser()).toEqual(ALICE);
    expect(fetchCall(fetchMock).url).toMatch(/\/dev\/users\/by-username\/alice$/);
  });

  it('asks for a username before calling the API', async () => {
    const fetchMock = stubFetch();
    const user = renderLogin();

    await user.click(button('Sign in'));

    expect(screen.getByText(USERNAME_ERROR)).toBeInTheDocument();
    expect(usernameInput()).toHaveAttribute('aria-invalid', 'true');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('accepts a 64-character username and rejects a 65-character one', async () => {
    const fetchMock = stubFetch(jsonResponse(ALICE));
    const user = renderLogin();

    await user.type(usernameInput(), 'a'.repeat(65));
    await user.click(button('Sign in'));
    expect(screen.getByText(USERNAME_ERROR)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    await user.type(usernameInput(), '{Backspace}');
    await user.click(button('Sign in'));
    expect(await screen.findByText(/Home page/)).toBeInTheDocument();
  });

  it('offers to register an unknown username, then creates the account', async () => {
    const fetchMock = stubFetch(notFound(), jsonResponse(ALICE, 201));
    const user = renderLogin();

    await reachRegistration(user);

    expect(screen.getByText(/No account is called “alice” yet/)).toBeInTheDocument();
    expect(usernameInput()).toHaveAttribute('readonly');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText(EMAIL_ERROR)).not.toBeInTheDocument();
    expect(emailInput()).toHaveAttribute('aria-invalid', 'false');

    await user.type(emailInput(), 'alice@example.com');
    await user.click(button('Create account'));

    expect(await screen.findByText(/Home page/)).toBeInTheDocument();
    expect(getCurrentUser()).toEqual(ALICE);
    const { url, init } = fetchCall(fetchMock, 1);
    expect(url).toMatch(/\/dev\/users$/);
    expect(JSON.parse(String(init.body))).toEqual({
      username: 'alice',
      email: 'alice@example.com',
    });
  });

  it.each([
    'not-an-email',
    'alice@example',
    'my alice@example.com',
    'alice@example.com now',
    `${'a'.repeat(244)}@example.com`,
  ])('asks for a valid email before registering: %s', async (email) => {
    const fetchMock = stubFetch(notFound());
    const user = renderLogin();
    await reachRegistration(user);

    await user.type(emailInput(), email);
    await user.click(button('Create account'));

    expect(screen.getByText(EMAIL_ERROR)).toBeInTheDocument();
    expect(emailInput()).toHaveAttribute('aria-invalid', 'true');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('accepts a 255-character email', async () => {
    const fetchMock = stubFetch(notFound(), jsonResponse(ALICE, 201));
    const user = renderLogin();
    await reachRegistration(user);

    await user.type(emailInput(), `${'a'.repeat(243)}@example.com`);
    await user.click(button('Create account'));

    expect(await screen.findByText(/Home page/)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("shows the backend's message when registration fails, including a 404", async () => {
    stubFetch(notFound(), jsonResponse({ detail: 'No such domain' }, 404));
    const user = renderLogin();
    await reachRegistration(user);
    await user.type(emailInput(), 'alice@example.com');

    await user.click(button('Create account'));

    expect(await screen.findByRole('alert')).toHaveTextContent('No such domain');
    expect(getCurrentUser()).toBeNull();
  });

  it('shows an error other than 404 instead of offering to register', async () => {
    stubFetch(new TypeError('Failed to fetch'));
    const user = renderLogin();

    await user.type(usernameInput(), 'alice');
    await user.click(button('Sign in'));

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the server');
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
  });

  it('falls back to a generic message when a response is not JSON', async () => {
    stubFetch(new Response('<html>', { status: 200 }), notFound(), new Response('<html>'));
    const user = renderLogin();

    await user.type(usernameInput(), 'alice');
    await user.click(button('Sign in'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Login failed.');

    await user.click(button('Sign in'));
    await user.type(await screen.findByLabelText('Email'), 'alice@example.com');
    await user.click(button('Create account'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Registration failed.');
  });

  it('clears the last error when trying again', async () => {
    stubFetch(new TypeError('Failed to fetch'), notFound());
    const user = renderLogin();
    await user.type(usernameInput(), 'alice');
    await user.click(button('Sign in'));
    await screen.findByRole('alert');

    await user.click(button('Sign in'));

    await screen.findByLabelText('Email');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('goes back to sign in with another username, clearing errors', async () => {
    stubFetch(notFound(), jsonResponse({ detail: 'Email already in use' }, 409));
    const user = renderLogin();
    await reachRegistration(user);
    await user.type(emailInput(), 'alice@example.com');
    await user.click(button('Create account'));
    await screen.findByRole('alert');

    await user.click(button('Use a different username'));

    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(usernameInput()).not.toHaveAttribute('readonly');
    await user.clear(usernameInput());
    expect(screen.queryByText(USERNAME_ERROR)).not.toBeInTheDocument();
    expect(button('Sign in')).toBeInTheDocument();
  });

  it('shows a progress label and ignores clicks while signing in', async () => {
    let respond: (response: Response) => void = () => {};
    const fetchMock = stubFetch();
    fetchMock.mockReturnValueOnce(new Promise((resolve) => (respond = resolve)));
    const user = renderLogin();

    await user.type(usernameInput(), 'alice');
    await user.click(button('Sign in'));

    expect(button('Signing in…')).toBeDisabled();
    respond(jsonResponse(ALICE));
    expect(await screen.findByText(/Home page/)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('shows a progress label while creating the account', async () => {
    let respond: (response: Response) => void = () => {};
    const fetchMock = stubFetch(notFound());
    fetchMock.mockReturnValueOnce(new Promise((resolve) => (respond = resolve)));
    const user = renderLogin();
    await reachRegistration(user);
    await user.type(emailInput(), 'alice@example.com');

    await user.click(button('Create account'));

    expect(button('Creating account…')).toBeDisabled();
    respond(jsonResponse(ALICE, 201));
    expect(await screen.findByText(/Home page/)).toBeInTheDocument();
  });
});
