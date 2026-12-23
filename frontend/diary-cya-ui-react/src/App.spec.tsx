import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import { getCurrentUser, setCurrentUser } from './core/session';
import { stubFetch } from './test/fetch';
import { ALICE, diaryResponses } from './test/fixtures';

function logIn() {
  setCurrentUser(ALICE);
  stubFetch(...diaryResponses());
}

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
  return userEvent.setup();
}

describe('App', () => {
  it('sends a logged-out visitor to the login screen', () => {
    renderAt('/');

    expect(screen.getByRole('heading', { name: 'CYA Diary' })).toBeInTheDocument();
    expect(screen.getByLabelText('Username')).toBeInTheDocument();
  });

  it('shows the timeline to a logged-in user', async () => {
    logIn();

    renderAt('/');

    expect(screen.getByRole('heading', { name: 'Timeline' })).toBeInTheDocument();
    expect(screen.getByText('alice')).toBeInTheDocument();
    expect(await screen.findByText(/No entries yet/)).toBeInTheDocument();
  });

  it('opens the log entry screen from the timeline', async () => {
    logIn();
    const user = renderAt('/');

    await user.click(screen.getByRole('link', { name: 'Log entry' }));

    expect(screen.getByRole('heading', { name: 'Log an entry' })).toBeInTheDocument();
  });

  it('marks the current screen in the header nav', async () => {
    logIn();
    const user = renderAt('/');
    const nav = within(screen.getByRole('navigation', { name: 'Main' }));

    expect(nav.getByRole('link', { name: 'Timeline' })).toHaveAttribute('aria-current', 'page');
    await user.click(nav.getByRole('link', { name: 'Log entry' }));

    expect(nav.getByRole('link', { name: 'Log entry' })).toHaveAttribute('aria-current', 'page');
    expect(nav.getByRole('link', { name: 'Timeline' })).not.toHaveAttribute('aria-current');
  });

  it('sends a logged-out visitor to the login screen from the log entry screen', () => {
    renderAt('/entries/new');

    expect(screen.getByLabelText('Username')).toBeInTheDocument();
  });

  it('redirects an unknown path to the timeline', () => {
    logIn();

    renderAt('/no/such/page');

    expect(screen.getByRole('heading', { name: 'Timeline' })).toBeInTheDocument();
  });

  it('logs out from the header and returns to the login screen', async () => {
    logIn();
    const user = renderAt('/');

    await user.click(screen.getByRole('button', { name: 'Log out' }));

    expect(getCurrentUser()).toBeNull();
    expect(screen.getByLabelText('Username')).toBeInTheDocument();
  });

  it('renders a username containing markup as text', () => {
    logIn();
    setCurrentUser({ ...ALICE, username: '<img src=x onerror=alert(1)>' });

    renderAt('/');

    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
    expect(document.querySelector('img')).toBeNull();
  });
});
