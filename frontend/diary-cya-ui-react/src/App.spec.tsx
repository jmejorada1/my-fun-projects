import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import { getCurrentUser, setCurrentUser } from './core/session';
import { ALICE } from './test/fixtures';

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

  it('shows the timeline to a logged-in user', () => {
    setCurrentUser(ALICE);

    renderAt('/');

    expect(screen.getByRole('heading', { name: 'Timeline' })).toBeInTheDocument();
    expect(screen.getByText('alice')).toBeInTheDocument();
  });

  it('redirects an unknown path to the timeline', () => {
    setCurrentUser(ALICE);

    renderAt('/no/such/page');

    expect(screen.getByRole('heading', { name: 'Timeline' })).toBeInTheDocument();
  });

  it('logs out from the header and returns to the login screen', async () => {
    setCurrentUser(ALICE);
    const user = renderAt('/');

    await user.click(screen.getByRole('button', { name: 'Log out' }));

    expect(getCurrentUser()).toBeNull();
    expect(screen.getByLabelText('Username')).toBeInTheDocument();
  });

  it('renders a username containing markup as text', () => {
    setCurrentUser({ ...ALICE, username: '<img src=x onerror=alert(1)>' });

    renderAt('/');

    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
    expect(document.querySelector('img')).toBeNull();
  });
});
